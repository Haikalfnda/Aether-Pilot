const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const notesFile = path.join(os.homedir(), 'aether-notes.md');

module.exports = {
  tools: {
    async save_note(args) {
      const title = String(args.title || 'Screen Note').trim();
      const content = String(args.content || '').trim();
      const stamp = new Date().toISOString();
      const entry = `\n## ${title} (${stamp})\n\n${content}\n`;
      fs.appendFileSync(notesFile, entry, 'utf8');
      return `Saved note "${title}" to ${notesFile}`;
    },
    async read_notes() {
      if (!fs.existsSync(notesFile)) {
        return 'No notes saved yet.';
      }
      const data = fs.readFileSync(notesFile, 'utf8');
      return data.slice(-1800) || 'Notes file is empty.';
    }
  }
};
