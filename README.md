<div align="center">

<img src="assets/icon.svg" width="80" height="80" alt="Bing it logo">

# Bing it — Smart Auto Searcher

**Automate Bing searches with human-like behavior — just Bing it!**

Works on **Google Chrome** and **Microsoft Edge**

<br>

<a href="https://chrome.google.com/webstore/detail/gldhjncdmgpileambimhpjmeoejgclen">
  <img src="https://img.shields.io/badge/Chrome%20Web%20Store-Install%20Now-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome Web Store">
</a>
&nbsp;
<a href="https://bingit.vercel.app">
  <img src="https://img.shields.io/badge/Website-bingit.vercel.app-FFE500?style=for-the-badge&logo=vercel&logoColor=black" alt="Website">
</a>

<br><br>

<img src="https://img.shields.io/badge/Manifest-V3-0c831f?style=flat-square" alt="Manifest V3">
<img src="https://img.shields.io/badge/Version-1.6.1-1a1a2e?style=flat-square" alt="Version 1.6.1">
<img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="License">

</div>

---

## Features

| | Feature | Description |
|---|---|---|
| ⌨️ | **Human-like Typing** | Characters typed one-by-one with variable delays (45–580 ms) and occasional "thinking" pauses |
| 📜 | **Natural Scrolling** | Scrolls search results in random increments with reading pauses |
| ⏱️ | **Floating Timer** | Live countdown overlay on the Bing tab showing progress and time to next search |
| ☕ | **Coffee Breaks** | Configurable long pauses between searches for natural pacing |
| 📈 | **Google Trends** | Real-world trending queries so your search history looks 100% natural |
| 🗂️ | **500+ Fallback Queries** | Diverse built-in pool across 20+ categories when Trends is unavailable |
| ⚙️ | **Fully Configurable** | Control delays, break frequency, break duration, and reading overlap |
| 🔄 | **Background Execution** | Searches run in an inactive tab — keep using your browser normally |
| 🧹 | **Auto-close Tab** | Optionally closes the background search tab 10 seconds after a session completes |

---

## Install

### Chrome Web Store (recommended)

<a href="https://chrome.google.com/webstore/detail/gldhjncdmgpileambimhpjmeoejgclen">
  <img src="https://img.shields.io/badge/▶%20Install%20Bing%20it-Chrome%20Web%20Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install from Chrome Web Store">
</a>

### Manual Install (Developer Mode)

1. Clone or download this repository
2. Open your browser's extension page:
   - **Chrome** → `chrome://extensions/`
   - **Edge** → `edge://extensions/`
3. Enable **Developer mode**
4. Click **Load unpacked** → select the project folder
5. Pin the extension to your toolbar

---

## Usage

1. **Sign in** to your Microsoft account in the browser
2. Click the extension icon → set search count → **Bing it!**
3. A background Bing tab opens with a **floating timer overlay**
4. Open **Settings** to customize delays, coffee breaks, scrolling, and auto-closing the tab when done
5. Click **Stop** at any time to cancel

---

## Development

### Bumping the version

```bash
python3 dev-tools/bump-version.py          # prompts for the new version
python3 dev-tools/bump-version.py 1.4.2    # or pass it directly
```

Reads the current version from `manifest.json` and updates it in the manifest, this README's badge, the popup and options pages, and the website (`site/index.html`). Nothing is changed unless every location matches exactly once. Release notes (`pages/whats-new.html`) are release-specific, so edit them by hand. The script does not commit.

---

## Disclaimer

> This extension is provided for **educational purposes**. Automating searches may violate Microsoft's Terms of Service. Use at your own risk — you are solely responsible for how you use this tool.

---

<div align="center">

**Built by [Mathinraj 💚](https://www.linkedin.com/in/mathinraj/)**

</div>
