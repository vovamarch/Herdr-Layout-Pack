import { View, div } from "gpui-kit";
import { checking, shared, setShared } from "herdr";

export default class EnableFiles extends View {
  init() {
    if (checking()) return;
    const current = shared("workspace.panels");
    const panels = Array.isArray(current) ? current : ["files", "changes"];
    setShared("workspace.panels", [...new Set([...panels, "files"])]);
  }

  render() {
    return div().p(16).child("Files is enabled in the tab bar.");
  }
}
