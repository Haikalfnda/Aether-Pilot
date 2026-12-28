#!/usr/bin/env bash
# Aether Pilot — macOS & Linux Quick Installer
# Usage: curl -fsSL https://raw.githubusercontent.com/Haikalfnda/Aether-Pilot/main/scripts/install.sh | bash

set -euo pipefail

echo ""
echo "  ⚡ Installing Aether Pilot (Multi-AI Desktop Copilot)..."
echo ""

command -v git >/dev/null 2>&1 || { echo "Error: git is required."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Error: Node.js 20+ is required."; exit 1; }

INSTALL_DIR="$HOME/.aether-pilot-app"

if [ -d "$INSTALL_DIR/.git" ]; then
  echo "Updating existing installation in $INSTALL_DIR..."
  cd "$INSTALL_DIR"
  git pull origin main
else
  echo "Cloning Aether Pilot to $INSTALL_DIR..."
  git clone https://github.com/Haikalfnda/Aether-Pilot.git "$INSTALL_DIR"
  cd "$INSTALL_DIR"
fi

echo "Installing dependencies..."
npm install

echo "Building Aether Pilot..."
npm run icons
npm run build

BIN_DIR="$HOME/.local/bin"
mkdir -p "$BIN_DIR"
cat > "$BIN_DIR/aether-pilot" <<EOF
#!/usr/bin/env bash
cd "$INSTALL_DIR" && npx electron . "\$@"
EOF
chmod +x "$BIN_DIR/aether-pilot"

echo ""
echo "  ✅ Aether Pilot installed!"
echo "  Run 'aether-pilot' (ensure ~/.local/bin is in your PATH) or:"
echo "    cd $INSTALL_DIR && npm start"
echo ""
