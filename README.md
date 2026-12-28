<div align="center">
  <img src="assets/icon.svg" alt="Aether Pilot Logo" width="110" height="110" />
  <h1>Aether Pilot</h1>
  <p>
    <strong>Open-Source Skydive-Style Desktop AI Copilot &amp; Extensible Plugin Platform</strong><br />
    Control your screen, get live visual HUD guidance, and run desktop automations powered by <em>any</em> Vision AI API — not locked to ChatGPT.
  </p>

  <p>
    <a href="#-installation">Install</a> •
    <a href="#-supported-ai-providers">AI Providers</a> •
    <a href="#-skydive-inspired-features">Features</a> •
    <a href="#-plugin-sdk-custom-ai--tools">Plugin SDK</a> •
    <a href="#-safety--guardrails">Safety</a>
  </p>
</div>

---

## ✨ Why Aether Pilot?

Inspired by OpenAI's **Skydive** real-time computer-use assistant, **Aether Pilot** gives you the same floating HUD overlay, animated AI ghost cursor, visual on-screen annotations, voice commands, and real-time desktop control — **completely open-source and model-agnostic**.

Plug in **Google Gemini**, **Anthropic Claude**, **OpenRouter (100+ models)**, **Groq**, **xAI Grok**, **OpenAI**, **Ollama / LM Studio (100% local & free)**, or drop in your own custom **AI Provider / Tool Plugin**.

> **Bahasa Indonesia:** Aether Pilot adalah aplikasi desktop & platform plugin bergaya **OpenAI Skydive** yang mendukung **berbagai API AI** (Gemini, Claude, OpenRouter, Groq, Ollama lokal, DeepSeek, hingga custom endpoint) — lengkap dengan *Ghost Cursor*, *Screen Overlay HUD*, *Guide Mode*, perintah suara, dan sistem keamanan *Double-Escape*.

---

## 🚀 Skydive-Inspired Features

| Capability | Description |
| :--- | :--- |
| **Multi-AI Engine (Zero Lock-In)** | Switch seamlessly between Gemini, Claude, OpenRouter, Groq, OpenAI, xAI Grok, Ollama, LM Studio, or any OpenAI-compatible API right from the floating dock. |
| **3 Collaboration Modes** | **Autopilot** (executes clicks, typing, scrolling, shortcuts), **Guide Mode** (highlights & points on screen without touching your mouse), and **Ask Screen** (instant visual Q&A). |
| **Transparent Full-Screen HUD** | Luminous screen-edge status aura, animated **Ghost AI Cursor** with click sonar ripples, bounding boxes, spotlights, arrows, and numbered step callouts. |
| **Voice Commands** | Built-in microphone recording with **Native Gemini Audio** (sends voice + screenshot directly) and automatic **Groq / OpenAI Whisper** transcription for other providers. |
| **Zero-Compilation Native OS Control** | Uses a DPI-aware persistent C#/Win32 `SendInput` daemon on Windows (sub-5ms Unicode typing & eased cursor movement), Quartz/AppleScript on macOS, and `xdotool` on Linux — zero `node-gyp` build failures! |
| **Extensible Plugin System** | Hot-load community **Provider Plugins** (new AI APIs) and **Tool Plugins** (clipboard, app launcher, shell runner, custom workflows) from `aether-plugin.json`. |
| **Safety First** | Non-blocking **Double-Escape (`Esc ×2`)** emergency kill switch, **Physical Mouse Takeover** auto-pause, **Human-in-the-Loop** confirmation for high-risk actions, and **OS-encrypted API key storage**. |

---

## 🤖 Supported AI Providers (Latest 2026 APIs + Live Model Sync)

| Provider | Vision | Voice Input | API Spec / Notes | Default Model |
| :--- | :---: | :---: | :---: | :--- |
| **Google Gemini** | ✅ | ✅ Native Audio | **Interactions API** (`/v1beta/interactions`, 1M ctx) | `gemini-3.5-flash-lite` |
| **Anthropic Claude** | ✅ | via Groq/OpenAI STT | `anthropic-version: 2026-10-21`, Bearer Auth | `claude-sonnet-5-6` |
| **OpenRouter** | ✅ | via Groq/OpenAI STT | 100+ frontier & open vision models | `google/gemini-4-hydrogen` |
| **Groq Cloud** | ✅ | ✅ Whisper Turbo | LPU low-latency multimodal | `qwen/qwen3.8-27b` |
| **OpenAI** | ✅ | ✅ Whisper | GPT-6 family (`max_completion_tokens`) | `gpt-6.1-terra` |
| **xAI Grok** | ✅ | via Groq/OpenAI STT | Grok 4.7 / 4.6 multimodal (500K ctx) | `grok-4.7` |
| **Ollama** | ✅ | — | **100% Local & Free** (Qwen3-VL GUI agent) | `qwen3-vl:8b` |
| **LM Studio** | ✅ | — | **100% Local & Free** | `local-model` |
| **Custom OpenAI-Compatible** | ✅ | Optional | Self-hosted / Cloud + **Sync Live Models** | `Qwen/Qwen3-VL-235B-A22B-Instruct` |
| **Provider Plugins** | ✅ | Optional | Extensible via `aether-plugin.json` | Plugin-defined |

> **Live Model Sync:** Click **Sync Live** next to the model picker in **APIs** to fetch the latest live `/models` catalog directly from your chosen provider at any time.

---

## 📦 Installation

### Option 1: Download Ready-to-Install App (Recommended)
Download the latest installer from [**GitHub Releases**](https://github.com/Haikalfnda/Aether-Pilot/releases):
- **Windows:** `Aether-Pilot-x.x.x-win-x64-setup.exe` (Installer) or `Aether-Pilot-x.x.x-win-x64-portable.exe`
- **macOS:** `Aether-Pilot-x.x.x-mac-arm64.dmg` / `x64.dmg`
- **Linux:** `Aether-Pilot-x.x.x-linux-x86_64.AppImage` or `.deb`

### Option 2: One-Command Quick Install

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/Haikalfnda/Aether-Pilot/main/scripts/install.ps1 | iex
```
*(Clones, builds, creates a Desktop shortcut, and launches Aether Pilot automatically!)*

**macOS / Linux (Bash):**
```bash
curl -fsSL https://raw.githubusercontent.com/Haikalfnda/Aether-Pilot/main/scripts/install.sh | bash
```

### Option 3: Build & Run from Source

**Prerequisites:** Node.js 20+ and Git. *(On Linux, also install `xdotool`: `sudo apt install xdotool`)*

```bash
git clone https://github.com/Haikalfnda/Aether-Pilot.git
cd Aether-Pilot
npm install
npm start
```

**Package your own installers locally:**
```bash
npm run dist:win     # Windows NSIS + Portable .exe in release/
npm run dist:mac     # macOS .dmg in release/
npm run dist:linux   # Linux .AppImage & .deb in release/
```

---

## 🎯 Quick Start

1. Launch **Aether Pilot** (or press **`Ctrl + Shift + Space`** anytime to show/hide the floating command dock).
2. Click **APIs** in the top-right of the dock.
3. Choose any provider (e.g., **Google Gemini**, **Anthropic Claude**, **OpenRouter**, **Groq**, or local **Ollama**), paste your API key (encrypted via OS keystore), and click **Test Connection**.
   - *Tip: Click **Preview HUD Overlay** inside Settings to test the Skydive Ghost Cursor & Screen Annotations immediately!*
   - You can also provide keys via environment variables: `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`.
4. Pick a mode (**Autopilot**, **Guide**, or **Ask Screen**), type or speak your instruction, and hit **Run**!

---

## 🧩 Plugin SDK (Custom AI & Tools)

Aether Pilot discovers plugins automatically from your user plugins folder (click **Plugins → Folder** or **Import Plugin** inside the app).

Every plugin is simply a folder containing an **`aether-plugin.json`** manifest and an optional **`index.js`** file. Ready-to-import examples are included in [`plugins-examples/`](plugins-examples/):

### 1. Custom AI Provider Plugin (`aether-plugin.json`)
Add any OpenAI-compatible Vision API (or custom JS adapter) with zero core code changes:
```json
{
  "id": "community.provider.deepseek-vl",
  "name": "DeepSeek / SiliconFlow Vision Plugin",
  "version": "1.0.0",
  "kind": "provider",
  "provider": {
    "id": "siliconflow-vl",
    "name": "SiliconFlow / DeepSeek VL",
    "shortName": "DeepSeek VL",
    "description": "Vision LLM provider plugin",
    "protocol": "openai-compatible",
    "defaultBaseUrl": "https://api.siliconflow.cn/v1",
    "defaultModel": "Qwen/Qwen2.5-VL-72B-Instruct",
    "requiresApiKey": true,
    "models": [
      { "id": "Qwen/Qwen2.5-VL-72B-Instruct", "label": "Qwen 2.5 VL 72B", "vision": true }
    ]
  }
}
```
*For fully custom HTTP protocols, set `"entry": "index.js"` and export `module.exports = { provider: { async planStep(req) { ... }, async testConnection(cfg) { ... } } }`.*

### 2. Custom Desktop Tool Plugin (`aether-plugin.json` + `index.js`)
Extend what Aether Pilot can execute alongside clicking and typing:
```js
// index.js
module.exports = {
  tools: {
    async save_note(args) {
      // Your custom logic here
      return `Saved note "${args.title}"`;
    }
  }
};
```

---

## 🛡️ Safety & Guardrails

- **Double-Escape Kill Switch:** Tap **`Esc` twice** rapidly (or press **`Ctrl + Shift + Esc`**) from anywhere on your OS to immediately abort the active run and cancel in-flight AI calls.
- **Mouse Takeover Detection:** Physically move your mouse while Autopilot is gliding — Aether Pilot detects cursor divergence and pauses automatically so you never fight the agent.
- **Human-in-the-Loop Confirmation:** High-risk actions (deleting files, payments/checkout, sending messages/emails, typing credentials, dangerous shortcuts like `Shift+Delete` / `Alt+F4`, or opt-in shell commands) pause the agent, glow the HUD **Amber**, and require explicit click approval.
- **Encrypted API Keys:** Keys are encrypted using Electron `safeStorage` (Windows DPAPI / macOS Keychain / Linux Secret Service) before writing to disk.

---

## 🏗️ Architecture

```mermaid
flowchart LR
  Dock["Floating Glass Dock (React)"] <--> IPC["Typed Preload Bridge"]
  HUD["Full-Screen Click-Through HUD"] <--> IPC
  IPC <--> Engine["Agent Execution Engine + Safety Guard"]
  Engine --> Capture["Multi-Monitor Screen Capture (0..1000 Grid)"]
  Engine --> Router["Multi-AI Router (Gemini / Claude / OpenRouter / Groq / Ollama / Plugins)"]
  Engine --> Control["OS Desktop Controller (Win32 SendInput / macOS Quartz / Linux xdotool)"]
  Engine --> Plugins["Plugin Manager (Provider & Tool Plugins)"]
```

---

## 🧪 Development & Testing

```bash
npm run dev        # Launch Electron with hot reload
npm run typecheck  # Strict TypeScript check
npm test           # Run Vitest unit suite
npm run build      # Build production bundles into out/
```

---

## 📄 License

MIT © 2026 [Haikalfnda](https://github.com/Haikalfnda)
