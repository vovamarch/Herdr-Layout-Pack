import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, Input, InputState, Scrollbar, VirtualListScrollHandle, v_virtual_list } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, writeTextFile, watchFolder, pickFolder, appHome, theme, settings, window, props, checking, nextCommand } from "herdr";
import { basename, parent, join, within, relative, hidden, documentKey, remap, sorted, matches, ancestors, splitWidth, diskText } from "./model.js";

const LANG = {md:"markdown", ts:"js", tsx:"js", jsx:"js", toml:"yaml", jsonc:"json", py:"python", sh:"bash", h:"c", rs:"rust"};
const MOD = "files-workspace";
function stored(key, fallback) {try {return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;} catch {return fallback;}}
function location() {
  const p=props() ?? {}, f=focused() ?? {}, space=spaces().find(s=>s.active), pane=panes().find(p=>p.pane===f.pane);
  return {space:p.folder ? "fixed" : space?.id ?? "default", root:p.folder ?? pane?.cwd ?? f.cwd ?? space?.folder,
    on:p.folder ? p.on ?? null : space?.machine ?? null};
}

export default class FilesWorkspace extends View {
  init(_p,cx) {
    this.handle=cx.focus_handle(); this.treeScroll=VirtualListScrollHandle.new();
    this.docs=[]; this.active=null; this.entries=new Map(); this.expanded=new Set(); this.marks={};
    this.projects=stored("projects",[]); this.roots=stored("roots",{}); this.drafts=stored("drafts",{});
    this.showHidden=stored("hidden",false); this.sort=stored("sort","name"); this.treeWidth=stored("tree-width",240);
    this.panelWidth=740; this.treeHeight=400; this.query=""; this.epoch=0; this.notice=null; this.indexPaths=null;
    this.filter=InputState.new({placeholder:"Filter / quick open…"});
    this.formInput=InputState.new({placeholder:"Name or project-relative path"});
    this.filter.on("change",(_e,cx)=>{this.query=this.filter.value(); if(this.query) this.ensureIndex(cx); cx.notify();});
    this.filter.on("submit",(_e,cx)=>{const first=this.visibleRows()[0]; if(first) this.toggle(first,cx);});
    this.formInput.on("submit",(_e,cx)=>this.performOperation(cx));
    if(checking()) return;
    cx.spawn(async cx=>{
      try {this.backendSource=await readTextFile(`${appHome()}/mods/${MOD}/fs_backend.py`); this.syncRoot(cx);
        const initial=props() ?? {};
        const previous=stored("open-tabs",[]);
        for(const item of previous.slice(0,20)) await this.openFile(item.path,cx,item.on,item.root,false);
        if(initial.file && initial.folder) await this.openFile(join(initial.folder,initial.file),cx,initial.on ?? null,initial.folder);
      } catch(e) {this.notice=String(e);} cx.notify();
    });
    cx.timer.every(2000,cx=>{if(window()?.active!==false && window()?.visible!==false) {this.syncRoot(cx); if(this.backendSource && !this.loading && Date.now()>=(this.nextRefresh??0)) this.refresh(cx);}});
    cx.spawn(async cx=>{for(;;) {const command=await nextCommand();
      if(command==="focus") (this.doc()?.code ?? this.filter).focus();
      if(command==="quick-open") this.filter.focus();
      if(command==="open-folder") this.chooseFolder(cx);
      if(command==="save") this.save(this.doc(),cx);
      if(command==="reveal") this.reveal(cx);
      cx.notify();}});
  }
  doc() {return this.docs.find(d=>d.id===this.active);}
  persist() {
    const drafts={...this.drafts};
    for(const d of this.docs) {
      if(d.dirty && d.code) drafts[d.id]={value:d.code.value(),original:d.original,root:d.root,on:d.on,path:d.path};
      else if(!d.loading && d.code) delete drafts[d.id];
    }
    this.drafts=drafts;
    localStorage.setItem("drafts",JSON.stringify(drafts));
    localStorage.setItem("open-tabs",JSON.stringify(this.docs.map(d=>({path:d.path,on:d.on,root:d.root}))));
  }
  async backend(action,args={},on=this.on) {
    if(!this.backendSource) throw Error("File service is loading");
    const r=await exec("python3",["-c",this.backendSource,action,JSON.stringify({root:this.root,...args})],{on,timeout:30000});
    let data; try {data=JSON.parse(r.stdout);} catch {throw Error(r.stderr || "File operation failed");}
    if(r.code!==0 || data.error) throw Error(data.error || r.stderr || "File operation failed");
    return data;
  }
  syncRoot(cx) {
    if(!this.backendSource) return;
    const loc=location(), selected=this.roots[loc.space] ?? {root:loc.root,on:loc.on,follow:true};
    const desired=selected.follow ? {root:loc.root,on:loc.on,follow:true} : selected;
    if(!desired.root) return;
    if(this.root!==desired.root || this.on!==desired.on || this.space!==loc.space) {
      this.space=loc.space; this.changeRoot(desired.root,desired.on,cx);
    }
  }
  changeRoot(root,on,cx) {
    this.watchTask?.cancel(); this.root=root; this.on=on??null; this.epoch++;
    this.entries=new Map(); this.expanded=new Set(); this.selected=null; this.indexPaths=null; this.gitOnly=false;
    this.marks={}; this.repo=null; this.branch=null; this.filter.set_value(""); this.query=""; this.loading=false;
    this.indexing=false; this.operation=null; this.treeLimit=false;
    this.refresh(cx); this.watch(cx);
  }
  selectProject(project,cx) {
    const loc=location(); this.roots[loc.space]={root:project.root,on:project.on??null,follow:false};
    localStorage.setItem("roots",JSON.stringify(this.roots)); this.projectsOpen=false;
    this.changeRoot(project.root,project.on,cx); cx.notify();
  }
  chooseFolder(cx) {cx.spawn(async cx=>{try {const root=await pickFolder({prompt:"Open project folder"});
    if(root) {const project={root,on:null}; this.projects=[project,...this.projects.filter(p=>p.root!==root || p.on)].slice(0,12);
      localStorage.setItem("projects",JSON.stringify(this.projects)); this.selectProject(project,cx);}
    } catch(e) {this.notice=String(e);} cx.notify();});}
  followTerminal(cx) {delete this.roots[location().space]; localStorage.setItem("roots",JSON.stringify(this.roots)); this.projectsOpen=false; this.syncRoot(cx); cx.notify();}
  watch(cx) {if(this.on) return; const epoch=this.epoch,root=this.root;
    cx.spawn(async cx=>{try {while(epoch===this.epoch) {this.watchTask=watchFolder(root); await this.watchTask;
      if(epoch!==this.epoch) return; this.nextRefresh=Date.now()+300; this.indexPaths=null; cx.notify();}}
      catch { /* Polling remains available for folders too large to watch. */ }});
  }
  refresh(cx) {
    if(!this.root || !this.backendSource || this.loading) return;
    const epoch=this.epoch,root=this.root,on=this.on; this.loading=true; this.nextRefresh=Date.now()+15000;
    cx.spawn(async cx=>{try {
      for(const path of ["",...this.expanded]) {const result=await this.backend("list",{root,path},on);
        if(epoch!==this.epoch) return; this.entries.set(path,result.entries); if(result.truncated) this.treeLimit=true;}
      const status=await this.backend("status",{root},on);
      if(epoch!==this.epoch) return;
      this.marks=status.marks; this.repo=status.repo; this.branch=status.branch; this.error=null;
      if(this.query && !this.indexPaths) this.ensureIndex(cx);
      this.scrollToReveal();
    } catch(e) {if(epoch===this.epoch) this.error=String(e);}
      finally {if(epoch===this.epoch) this.loading=false; cx.notify();}});
  }
  ensureIndex(cx) {
    if(this.indexPaths || this.indexing || !this.root || !this.backendSource) return;
    const epoch=this.epoch; this.indexing=true;
    cx.spawn(async cx=>{try {const result=await this.backend("index");
      if(epoch===this.epoch) {this.indexPaths=result.paths; this.indexNote=`${result.description}${result.truncated?" · first 20,000 paths":""}`;}
    } catch(e) {if(epoch===this.epoch) this.error=String(e);}
    finally {if(epoch===this.epoch) this.indexing=false; cx.notify();}});
  }
  visibleRows() {
    if(this.query) return matches(this.indexPaths??[],this.query,this.showHidden).map(rel=>({rel,path:join(this.root,rel),name:basename(rel),dir:false,depth:0}));
    if(this.gitOnly) return Object.keys(this.marks).filter(p=>this.showHidden || !hidden(p)).sort().map(rel=>({rel,path:join(this.root,rel),name:basename(rel),dir:false,depth:0}));
    const result=[];
    const walk=(prefix,depth)=>{if(depth>40 || result.length>=5000) return;
      for(const entry of sorted(this.entries.get(prefix)??[],this.sort)) {
        if(!this.showHidden && entry.name.startsWith(".")) continue;
        const rel=prefix?`${prefix}/${entry.name}`:entry.name;
        result.push({...entry,rel,path:join(this.root,rel),depth});
        if(entry.dir && this.expanded.has(rel)) walk(rel,depth+1);
      }};
    walk("",0); return result;
  }
  toggle(row,cx) {this.selected=row;
    if(row.dir) {if(this.expanded.has(row.rel)) this.expanded.delete(row.rel); else this.expanded.add(row.rel);
      this.nextRefresh=0; this.refresh(cx); cx.notify();}
    else cx.spawn(cx=>this.openFile(row.path,cx));
  }
  async openFile(path,cx,on=this.on,root=this.root,activate=true) {
    const id=documentKey(path,on), existing=this.docs.find(d=>d.id===id);
    if(existing) {if(activate) this.active=id; cx.notify(); return existing;}
    if(this.docs.length>=20) {this.notice="Close a file tab before opening another (20-tab limit)."; cx.notify(); return;}
    const doc={id,path,on:on??null,root,loading:true,dirty:false,editable:false};
    this.docs.push(doc); if(activate || !this.active) this.active=id; cx.notify();
    try {
      const text=await readTextFile(path,{on}), draft=this.drafts[id];
      if(!this.docs.includes(doc)) return;
      if(text===null && !draft) throw Error("File no longer exists. Git diff may still be available.");
      if(text?.includes("\0") && !draft) throw Error("Binary file · text editing unavailable.");
      const ext=basename(path).split(".").pop().toLowerCase(), loaded=text??"";
      doc.original=draft?.original??text; doc.crlf=doc.original?.includes("\r\n")&&!/(^|[^\r])\n/.test(doc.original);
      doc.editable=!on && (draft?.value??loaded).length<=400000; const t=theme();
      doc.code=EditorState.new({language:LANG[ext]??ext,readonly:!doc.editable,soft_wrap:["md","txt"].includes(ext),
        value:draft?.value??(loaded.length>400000?loaded.slice(0,400000)+"\n… (read-only preview truncated)":loaded),
        syntax:{keyword:t.ansi5,string:t.ansi2,comment:t.dim,function:t.ansi4,type:t.ansi3,number:t.ansi1,constant:t.ansi6}});
      doc.clean=draft?null:doc.code.value(); doc.dirty=Boolean(draft);
      if(draft) doc.note="Recovered unsaved edits. Save checks the original disk snapshot.";
      if(!doc.editable) doc.note=on?"Remote file · read-only.":"Large file · read-only preview.";
      doc.code.on("change",(_e,cx)=>{doc.dirty=doc.code.value()!==doc.clean; this.persist(); cx.notify();});
    } catch(e) {doc.error=String(e);} finally {doc.loading=false; this.persist(); cx.notify();}
    return doc;
  }
  save(doc,cx,after) {
    if(!doc?.code || !doc.editable || !doc.dirty || doc.saving) return;
    const buffer=doc.code.value(), value=diskText(doc,buffer), path=doc.path;
    doc.saving=true; this.notice=null; cx.notify();
    cx.spawn(async cx=>{try {await writeTextFile(path,value,doc.original);
      doc.original=value; doc.clean=buffer; doc.dirty=doc.code.value()!==buffer;
      this.notice=doc.dirty?"Saved; newer edits remain unsaved.":`Saved ${basename(path)}.`;
      this.persist(); this.nextRefresh=0;
    } catch(e) {this.notice=`Save failed: ${e}. Your editor buffer is preserved.`;}
    finally {doc.saving=false; cx.notify();}
    if(!doc.dirty && after) after(cx);});
  }
  closeTab(doc,cx,discard=false) {
    if(doc.saving) return;
    if(doc.dirty && !discard) {this.pendingClose=doc.id; cx.notify(); return;}
    doc.code?.release(); doc.diffCode?.release(); this.docs=this.docs.filter(d=>d!==doc);
    if(this.active===doc.id) this.active=this.docs[this.docs.length-1]?.id??null;
    this.pendingClose=null; delete this.drafts[doc.id]; this.persist(); cx.notify();
  }
  reload(doc,cx,discard=false) {
    if(!doc || doc.saving) return;
    if(doc.dirty && !discard) {this.pendingReload=doc.id; cx.notify(); return;}
    const {path,on,root}=doc; this.closeTab(doc,cx,true); cx.spawn(cx=>this.openFile(path,cx,on,root)); this.pendingReload=null;
  }
  reveal(cx,path=this.doc()?.path) {
    if(!path) return;
    const doc=this.docs.find(d=>d.path===path);
    if(!within(path,this.root) || (doc && doc.on!==this.on)) {this.selectProject({root:doc?.root??parent(path),on:doc?.on??null},cx);}
    const rel=relative(path,this.root); this.filter.set_value(""); this.query=""; this.gitOnly=false;
    if(hidden(rel)) {this.showHidden=true; localStorage.setItem("hidden","true");}
    for(const folder of ancestors(rel)) this.expanded.add(folder);
    this.revealTarget=path; this.selected={path,rel,dir:false}; this.nextRefresh=0; this.refresh(cx); cx.notify();
  }
  scrollToReveal() {if(!this.revealTarget) return;
    const index=this.visibleRows().findIndex(row=>row.path===this.revealTarget);
    if(index>=0) {this.treeScroll.scroll_to_item(index,"center"); this.revealTarget=null;}}
  startOperation(kind,cx) {
    if(this.on) return;
    const doc=this.doc(), selected=this.selected??(doc && within(doc.path,this.root)?{path:doc.path,dir:false}:null);
    if(["rename","move"].includes(kind) && !selected) return;
    this.operation={kind,source:selected?.path};
    const target=selected?.dir?selected.path:selected?parent(selected.path):this.root;
    this.formInput.set_value(kind==="rename"?basename(selected.path):kind==="move"?relative(selected.path,this.root):join(relative(target,this.root)||"",kind==="create-folder"?"new-folder":"new-file.txt").replace(/^\//,""));
    this.formInput.focus(); cx.notify();
  }
  performOperation(cx) {
    if(!this.operation || this.busy || this.on) return;
    if(this.docs.some(d=>d.saving)) {this.notice="Wait for the active save to finish."; cx.notify(); return;}
    const op=this.operation, value=this.formInput.value().trim(), root=this.root,on=this.on;
    this.busy=true; cx.notify();
    cx.spawn(async cx=>{try {
      const args={root,path:value,source:op.source,name:value,destination:value};
      const result=await this.backend(op.kind,args,on);
      if(result.source) {
        for(const d of this.docs) if(d.on===on && within(d.path,result.source)) {delete this.drafts[d.id]; const wasActive=d.id===this.active;
          d.path=remap(d.path,result.source,result.path); d.id=documentKey(d.path,d.on); d.diffCode?.release(); d.diffCode=null; d.diff=false;
          if(wasActive) this.active=d.id;}
      }
      this.operation=null; this.notice=`${op.kind}: ${result.path}`; this.indexPaths=null; this.entries.clear();
      this.selected={path:result.path,dir:op.kind==="create-folder"}; this.persist(); this.nextRefresh=0;
      if(op.kind==="create-file") await this.openFile(result.path,cx,on,root);
      if(this.root!==root || this.on!==on) this.selectProject({root,on},cx);
      this.reveal(cx,result.path);
    } catch(e) {this.notice=String(e);} finally {this.busy=false; cx.notify();}});
  }
  copyPath(cx) {const path=this.selected?.path??this.doc()?.path; if(path) {cx.write_to_clipboard(path); this.notice="Path copied."; cx.notify();}}
  diff(doc,cx) {
    if(!doc) return;
    if(doc.diff) {doc.diff=false; cx.notify(); return;}
    const path=doc.path; doc.diff=true; doc.diffLoading=true; cx.notify();
    cx.spawn(async cx=>{try {const result=await this.backend("diff",{root:doc.root,path},doc.on);
      if(doc.path!==path || !this.docs.includes(doc)) return; doc.diffCode?.release(); doc.diffCode=EditorState.new({language:"diff",readonly:true,value:result.text});
      doc.diffNote=`Git HEAD → saved working file${result.truncated?" · truncated":""}. Unsaved editor edits are not included.`;
    } catch(e) {doc.diffNote=String(e);} finally {doc.diffLoading=false; cx.notify();}});
  }
  button(id,label,enabled,fn,t) {return div().id(id).h(26).px(7).flex_none().flex().items_center().rounded(5).text_size(11)
    .bg(t.raised).text_color(enabled?t.foreground:t.dim).when(enabled,e=>e.cursor_pointer().hover(s=>s.bg(t.hover)))
    .on_click((_e,cx)=>{if(enabled) fn(cx);}).child(label);}
  render(cx) {
    if(!checking()) this.syncRoot(cx);
    const t=theme(), doc=this.doc(), rows=this.visibleRows(), btn=(id,label,enabled,fn)=>this.button(id,label,enabled,fn,t);
    const target=this.selected?.path??doc?.path, canManage=Boolean(target && this.root && within(target,this.root) && !this.on && (this.selected || !doc?.on));
    const toolbar=h_flex().h(36).px(8).gap(5).flex_none().items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().text_size(12).child("Files"))
      .child(btn("wf-folder","Open folder…",true,cx=>this.chooseFolder(cx)))
      .child(btn("wf-roots","Projects ▾",true,cx=>{this.projectsOpen=!this.projectsOpen;cx.notify();}))
      .child(div().min_w(0).flex_1().truncate().text_size(11).text_color(t.dim).child(this.root??"Choose a folder"))
      .child(btn("wf-refresh","↻",!this.loading,cx=>{this.nextRefresh=0;this.indexPaths=null;this.refresh(cx);}))
      .child(btn("wf-quick","Quick open",true,()=>this.filter.focus()));
    const roots=this.projectsOpen?v_flex().p(8).gap(4).flex_none().bg(t.raised)
      .child(btn("wf-follow","Use active terminal folder",true,cx=>this.followTerminal(cx)))
      .children(this.projects.map((p,i)=>btn(`wf-project-${i}`,p.root,true,cx=>this.selectProject(p,cx)))):null;
    const selectedActions=h_flex().h(32).px(8).gap(4).flex_none().items_center().border_b(1).border_color(t.border)
      .child(btn("wf-new-file","+ File",!this.on,cx=>this.startOperation("create-file",cx)))
      .child(btn("wf-new-folder","+ Folder",!this.on,cx=>this.startOperation("create-folder",cx)))
      .child(btn("wf-rename","Rename",canManage,cx=>this.startOperation("rename",cx)))
      .child(btn("wf-move","Move",canManage,cx=>this.startOperation("move",cx)))
      .child(btn("wf-copy","Copy path",Boolean(target),cx=>this.copyPath(cx)))
      .child(div().flex_1())
      .child(btn("wf-hidden",this.showHidden?"Hide dotfiles":"Show dotfiles",true,cx=>{this.showHidden=!this.showHidden;localStorage.setItem("hidden",JSON.stringify(this.showHidden));cx.notify();}))
      .child(btn("wf-sort",`Sort: ${this.sort}`,true,cx=>{const modes=["name","modified","type","size"];this.sort=modes[(modes.indexOf(this.sort)+1)%modes.length];localStorage.setItem("sort",JSON.stringify(this.sort));cx.notify();}));
    const filter=h_flex().h(32).px(7).gap(4).items_center().flex_none().border_b(1).border_color(t.border)
      .child(Input.new(this.filter).flex_1().min_w(0).text_size(12))
      .child(btn("wf-clear","×",Boolean(this.query),cx=>{this.filter.set_value("");this.query="";cx.notify();}))
      .child(btn("wf-git",this.gitOnly?"All":"Git",Boolean(this.repo),cx=>{this.gitOnly=!this.gitOnly;cx.notify();}));
    const tree=v_flex().w(splitWidth(this.treeWidth,this.panelWidth)).flex_none().min_h(0).h_full()
      .child(filter)
      .child(div().h(23).px(8).flex_none().text_size(11).text_color(t.dim).child(this.branch?`${this.branch} · ${Object.keys(this.marks).length} changes`:"Project files"))
      .child(div().id("wf-tree-viewport").flex_1().min_h(0).relative()
        .on_size_change((size,cx)=>{const height=Math.max(1,size.height/(settings().zoom??1));if(this.treeHeight!==height){this.treeHeight=height;cx.notify();}})
        .child(v_virtual_list("wf-tree",rows.length,27,i=>rows[i]?.path??String(i),range=>rows.slice(range.start,range.end).map(row=>{
        const mark=this.marks[row.rel]; return h_flex().id(`wf-row-${row.rel}`).h(27).pl(6+row.depth*13).pr(5).gap(5).items_center().cursor_pointer()
          .when(this.selected?.path===row.path,e=>e.bg(t.selected)).hover(s=>s.bg(t.hover))
          .child(div().w(13).flex_none().text_color(t.dim).child(row.dir?(this.expanded.has(row.rel)?"▾":"▸"):""))
          .child(svg(`mods/${MOD}/${row.dir?"folder":"file"}.svg`).size(13).flex_none().text_color(t.muted))
          .child(div().min_w(0).flex_1().truncate().text_size(12).child(this.query||this.gitOnly?row.rel:row.name))
          .when(Boolean(mark),e=>e.child(div().w(15).text_size(11).text_color(mark==="D"?t.ansi1:mark==="M"?t.blocked:t.ansi2).child(mark)));
      })).track_scroll(this.treeScroll).h(this.treeHeight).w_full()
        .on_item_click((key,cx)=>{const row=this.visibleRows().find(row=>row.path===key);if(row)this.toggle(row,cx);}))
        .child(Scrollbar.vertical("wf-tree").absolute().inset_0()))
      .when(!rows.length,e=>e.child(div().p(10).text_size(12).text_color(t.dim).child(this.error??(this.loading||this.indexing?"Loading…":this.query?"No matching filenames":"No files"))))
      .when(Boolean(this.query),e=>e.child(div().p(6).flex_none().text_size(10).text_color(t.dim).child(this.indexNote??"Indexing project…")));
    const tabs=h_flex().h(32).gap(3).px(5).flex_none().items_center().overflow_x_scrollbar().border_b(1).border_color(t.border)
      .children(this.docs.map(d=>h_flex().id(`wf-tab-${d.id}`).h(27).px(7).gap(6).flex_none().items_center().rounded(4).bg(this.active===d.id?t.selected:t.chrome)
        .on_click((_e,cx)=>{this.active=d.id;cx.notify();})
        .child(div().text_size(12).cursor_pointer().child(`${d.dirty?"● ":""}${basename(d.path)}`))
        .child(div().id(`wf-close-${d.id}`).px(3).cursor_pointer().on_click((_e,cx)=>{cx.stop_propagation();this.closeTab(d,cx);}).child("×"))));
    const crumbs=h_flex().h(28).px(7).gap(3).flex_none().items_center().overflow_x_scrollbar();
    if(doc) {let path=doc.root; crumbs.child(btn("wf-crumb-root",basename(path),true,cx=>{this.selectProject({root:doc.root,on:doc.on},cx);}));
      const parts=within(doc.path,doc.root)?relative(doc.path,doc.root).split("/"):[basename(doc.path)];
      parts.forEach((part,i)=>{path=join(path,part);const here=path;crumbs.child(div().text_color(t.dim).child("/"));
        crumbs.child(btn(`wf-crumb-${i}`,part,i<parts.length-1,cx=>{this.reveal(cx,join(here,"_"));this.selected={path:here,dir:true};}));});}
    const docActions=h_flex().h(31).px(7).gap(5).items_center().flex_none().border_b(1).border_color(t.border)
      .child(btn("wf-save",doc?.saving?"Saving…":"Save",Boolean(doc?.dirty&&doc.editable&&!doc.saving),cx=>this.save(doc,cx)))
      .child(btn("wf-reload","Reload",Boolean(doc&&!doc.saving),cx=>this.reload(doc,cx)))
      .child(btn("wf-reveal","Reveal",Boolean(doc),cx=>this.reveal(cx)))
      .child(btn("wf-diff",doc?.diff?"Editor":"Git diff",Boolean(doc),cx=>this.diff(doc,cx)));
    const editor=v_flex().flex_1().min_w(0).h_full().min_h(0).child(tabs).child(crumbs).child(docActions);
    const pending=this.docs.find(d=>d.id===(this.pendingClose??this.pendingReload));
    if(pending) {const close=Boolean(this.pendingClose); const finish=nextCx=>close?this.closeTab(pending,nextCx,true):this.reload(pending,nextCx,true);
      editor.child(v_flex().p(8).gap(5).flex_none().bg(t.raised).child(div().text_size(12).child(`Unsaved changes: ${basename(pending.path)}`))
        .child(h_flex().gap(4).child(btn("wf-pending-save","Save & continue",!pending.saving,cx=>this.save(pending,cx,finish)))
          .child(btn("wf-pending-discard","Discard",!pending.saving,finish))
          .child(btn("wf-pending-cancel","Cancel",true,cx=>{this.pendingClose=null;this.pendingReload=null;cx.notify();}))));}
    if(doc?.note) editor.child(div().p(6).flex_none().text_size(11).text_color(t.muted).child(doc.note));
    if(doc?.diff) {editor.child(div().p(6).flex_none().text_size(11).text_color(t.muted).child(doc.diffNote??"Loading Git diff…"));
      editor.child(doc.diffCode?Editor.new(doc.diffCode).flex_1().min_h(0):div().p(12).child(doc.diffLoading?"Loading…":"Diff unavailable"));}
    else editor.child(doc?.code?Editor.new(doc.code).font_family(settings().font_family).text_size(settings().font_size).flex_1().min_h(0):div().p(18).text_color(t.dim).text_size(13).child(doc?.error??(doc?.loading?"Loading file…":"Choose a file, or use Quick open.")));
    const divider=div().id("wf-divider").w(6).h_full().flex_none().bg(this.drag?t.accent:t.border).cursor_col_resize()
      .on_mouse_down("left",(e,cx)=>{this.drag={x:e.position.x,width:this.treeWidth};cx.stop_propagation();cx.notify();});
    const result=v_flex().id("files-workspace").track_focus(this.handle).size_full().min_h(0).rounded(9).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .on_size_change((size,cx)=>{const width=size.width/(settings().zoom??1);if(this.panelWidth!==width){this.panelWidth=width;cx.notify();}})
      .on_window_mouse_move((e,cx)=>{if(!this.drag)return;if(e.pressed_button!=="left"){this.drag=null;return;}
        this.treeWidth=splitWidth(this.drag.width+(e.position.x-this.drag.x)/(settings().zoom??1),this.panelWidth);cx.notify();})
      .on_window_mouse_up("left",(_e,cx)=>{if(this.drag){this.drag=null;localStorage.setItem("tree-width",JSON.stringify(this.treeWidth));cx.notify();}})
      .on_key_down((e,cx)=>{if(["cmd-s","ctrl-s"].includes(e.keystroke)){cx.stop_propagation();this.save(this.doc(),cx);}
        if(["cmd-p","ctrl-p"].includes(e.keystroke)){cx.stop_propagation();this.filter.focus();}
        if(e.keystroke==="escape"){this.filter.set_value("");this.query="";this.operation=null;cx.notify();}})
      .child(toolbar).when(Boolean(roots),e=>e.child(roots)).child(selectedActions);
    if(this.operation) result.child(v_flex().p(8).gap(5).flex_none().bg(t.raised)
      .child(div().text_size(12).child(`${this.operation.kind}${this.operation.source?": "+this.operation.source:""}. Paths are relative to the project; existing destinations are never overwritten.`))
      .child(h_flex().gap(5).child(Input.new(this.formInput).flex_1().min_w(0).text_size(12))
        .child(btn("wf-operation-apply",this.busy?"Working…":"Apply",!this.busy,cx=>this.performOperation(cx)))
        .child(btn("wf-operation-cancel","Cancel",!this.busy,cx=>{this.operation=null;cx.notify();}))));
    if(this.notice) result.child(div().p(7).flex_none().text_size(11).text_color(t.muted).child(this.notice));
    return result.child(h_flex().min_h(0).flex_1().child(tree).child(divider).child(editor));
  }
}
