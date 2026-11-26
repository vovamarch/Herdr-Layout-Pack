# Herdr Desktop Layout Pack

A standard Herdr layout pack with the TTT desktop, Workbench, custom file panels,
themes, shortcuts and portable preferences.

![Desktop layout schematic](preview.png)

## Use from GitHub

This folder is ready to be the root of a GitHub repository. The Git repository
uses the main branch and has no configured remote.

After publishing it, give its repository URL to a Herdr agent with:

> Read the local Herdr AGENTS.md, then add this layout pack from the repository URL. Follow its RECIPE.md.

For optional discovery in Herdr's public gallery, add the GitHub repository topic
herdr-layout. No repository has been created or published automatically.

## Add it on another machine

1. Install and open the Herdr desktop app.
2. Copy this folder to that machine, or extract the supplied ZIP.
3. In a Herdr agent conversation, attach or give the location of this folder and say:

> Read the local Herdr AGENTS.md, then add this layout pack. Follow its RECIPE.md.

The agent performs Herdr's documented layout/mod installation flow. There are no
standalone restore or installation scripts for you to run.

Herdr app 0.1.18 does not have a File > Import ZIP command. This is its documented
layout-pack format, not a file that Herdr imports by double-clicking. A ZIP is
provided only to transport the folder. The same pack could be hosted in a GitHub
repository for URL-based installation, but it has not been published.

## What is included

- layouts/, mods/, themes/ and keys.json: the standard layout-pack files.
- RECIPE.md: the installation brief for the Herdr agent.
- preferences/: the saved Herdr look/UI and TTT preferences and Markdown plugin.
- optional/: disabled Neovim source/settings and optional macOS login startup.
- manifest.json: the entry layout, dependencies, upstreams and pinned tool versions.
- preview.png: a schematic preview with no personal session information.

TTT 1.13.0 is a separate application dependency; its compiled executable is not
inside this portable pack. The importing agent handles checking/installing the
appropriate build as described in the recipe.

Configured agents, personal agent names, credentials, session histories, connection
details, recent files and editor buffers are excluded. Neovim remains disabled.

The original raw configuration snapshot is a separate folder and is unchanged.

Git ignore rules exclude common credentials, agent launch configuration and runtime
state. They are a safeguard; review new files before committing or publishing them.
