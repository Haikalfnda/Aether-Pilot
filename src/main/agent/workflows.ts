import fs from 'node:fs';
import path from 'node:path';
import type { SavedWorkflow } from '../../shared/types';

export class WorkflowStore {
  private filePath: string;
  private cache: SavedWorkflow[] = [];

  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    this.filePath = path.join(dir, 'workflows.json');
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (Array.isArray(parsed)) {
          this.cache = parsed;
        }
      }
    } catch {
      this.cache = [];
    }
  }

  private persist(): void {
    fs.writeFileSync(this.filePath, JSON.stringify(this.cache, null, 2), 'utf8');
  }

  list(): SavedWorkflow[] {
    return structuredClone(this.cache);
  }

  find(name: string): SavedWorkflow | undefined {
    const target = name.trim().toLowerCase();
    return this.cache.find((w) => w.name.toLowerCase() === target);
  }

  save(name: string, steps: string[]): SavedWorkflow[] {
    const cleanName = name.trim();
    const cleanSteps = steps.map((s) => s.trim()).filter(Boolean);
    if (!cleanName || cleanSteps.length === 0) return this.list();

    const idx = this.cache.findIndex((w) => w.name.toLowerCase() === cleanName.toLowerCase());
    const entry: SavedWorkflow = { name: cleanName, steps: cleanSteps, createdAt: Date.now() };
    if (idx >= 0) {
      this.cache[idx] = entry;
    } else {
      this.cache.push(entry);
    }
    this.persist();
    return this.list();
  }

  remove(name: string): SavedWorkflow[] {
    const target = name.trim().toLowerCase();
    this.cache = this.cache.filter((w) => w.name.toLowerCase() !== target);
    this.persist();
    return this.list();
  }
}
