/**
 * A small client for the real @iqidis/blackboard-mcp server. It starts the
 * server as a child process and talks to it over MCP on stdio. The server keeps
 * its state in `<store>/.blackboard/`, so the store folder is the board.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type EntryType = "observation" | "analysis" | "calculation" | "strategy" | "gap";
export type EntryStatus = "active" | "disputed" | "superseded" | "retracted";
export type SignalType = "question" | "convergence_gap" | "contradiction_resolution" | "source_gap";
export type Priority = "low" | "medium" | "high" | "critical";

export interface EntrySource {
  document: string;
  section: string;
  evidence: string;
}

export interface BoardEntry {
  id: string;
  type: EntryType;
  label: string;
  content: string;
  source: EntrySource | null;
  confidence: number;
  status: EntryStatus;
  tags: string[];
  created_by: string;
  iteration: number;
  opens_questions: string[];
  supports_entries: string[];
  contradicts_entries: string[];
  supersedes_entries: string[];
  addresses_signals: string[];
}

export interface NewEntry {
  type: EntryType;
  label: string;
  content: string;
  source?: EntrySource;
  confidence?: number;
  tags?: string[];
  opens_questions?: string[];
  supports_entries?: string[];
  contradicts_entries?: string[];
  supersedes_entries?: string[];
  addresses_signals?: string[];
}

export interface BoardSignal {
  id: string;
  type: SignalType;
  content: string;
  origin_entry: string;
  priority: Priority;
  status: "open" | "addressed" | "expired";
  addressed_by: string | null;
  iteration_created: number;
}

export interface BoardDocument {
  id: string;
  name: string;
  sections: string[];
  sections_read: string[];
  read_status: "unread" | "partially_read" | "fully_read";
  text_length: number;
}

export interface BoardState {
  id: string;
  task: string;
  iteration: number;
  entries: BoardEntry[];
  /** The server returns open signals only. */
  openSignals: BoardSignal[];
  documents: BoardDocument[];
}

export interface Convergence {
  converged: boolean;
  blockers: string[];
}

const SERVER = fileURLToPath(import.meta.resolve("@iqidis/blackboard-mcp"));

function normalizeEntry(raw: Record<string, unknown>): BoardEntry {
  const list = (key: string) => (Array.isArray(raw[key]) ? (raw[key] as string[]) : []);
  return {
    id: String(raw.id),
    type: raw.type as EntryType,
    label: typeof raw.label === "string" ? raw.label : "",
    content: String(raw.content ?? ""),
    source: (raw.source as EntrySource | undefined) ?? null,
    confidence: Number(raw.confidence),
    status: raw.status as EntryStatus,
    tags: list("tags"),
    created_by: String(raw.created_by ?? ""),
    iteration: Number(raw.iteration ?? 0),
    opens_questions: list("opens_questions"),
    supports_entries: list("supports_entries"),
    contradicts_entries: list("contradicts_entries"),
    supersedes_entries: list("supersedes_entries"),
    addresses_signals: list("addresses_signals"),
  };
}

export class Board {
  readonly store: string;
  readonly client: Client;
  /** Number of tool calls made, for timing reports. */
  calls = 0;

  constructor(store: string, client: Client) {
    this.store = store;
    this.client = client;
  }

  static async open(store: string): Promise<Board> {
    const dir = resolve(store);
    mkdirSync(dir, { recursive: true });
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
    env.CLAUDE_PROJECT_DIR = dir;
    env.BLACKBOARD_MCP_OUTPUT = "json";
    const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER], cwd: dir, env, stderr: "pipe" });
    const client = new Client({ name: "kitna-bacha-knowledge", version: "0.1.0" });
    await client.connect(transport);
    return new Board(dir, client);
  }

  async close(): Promise<void> {
    await this.client.close();
  }

  async toolNames(): Promise<string[]> {
    return (await this.client.listTools()).tools.map((t) => t.name);
  }

  async call(name: string, args: Record<string, unknown>): Promise<any> {
    this.calls++;
    const res = await this.client.callTool({ name, arguments: args });
    const content = (res.content ?? []) as { type: string; text?: string }[];
    const text = content.find((c) => c.type === "text")?.text ?? "";
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`${name} did not return JSON: ${text.slice(0, 200)}`);
    }
    if (res.isError || (data && typeof data === "object" && "error" in data)) {
      throw new Error(`${name} failed: ${data?.error ?? text.slice(0, 200)}`);
    }
    return data;
  }

  async list(): Promise<{ blackboard_id: string; task: string }[]> {
    return (await this.call("bb_list", {})).blackboards;
  }

  async create(task: string, metadata: Record<string, unknown>): Promise<string> {
    return (await this.call("bb_create", { task, metadata: JSON.stringify(metadata) })).blackboard_id;
  }

  async addDocument(bb: string, name: string, text: string, sections: string[]): Promise<string> {
    return (await this.call("bb_add_document", { blackboard_id: bb, name, text, sections })).doc_id;
  }

  async markRead(bb: string, docId: string): Promise<void> {
    await this.call("bb_mark_read", { blackboard_id: bb, doc_id: docId });
  }

  /** Adds entries in order and returns them as the server stored them. */
  async addEntries(bb: string, entries: NewEntry[], workerId: string): Promise<BoardEntry[]> {
    if (entries.length === 0) return [];
    const out = await this.call("bb_add_entries", { blackboard_id: bb, entries, worker_id: workerId });
    return (out.created_entries as Record<string, unknown>[]).map(normalizeEntry);
  }

  async addSignal(bb: string, type: SignalType, content: string, priority: Priority, originEntry: string): Promise<BoardSignal | null> {
    const out = await this.call("bb_add_signal", { blackboard_id: bb, signal_type: type, content, priority, origin_entry: originEntry });
    return out.deduped ? null : (out.signal as BoardSignal);
  }

  async state(bb: string): Promise<BoardState> {
    const out = await this.call("bb_get_state", {
      blackboard_id: bb,
      entry_status: "active,disputed,superseded,retracted",
      max_entries: 1_000_000,
    });
    return {
      id: out.blackboard_id,
      task: out.task,
      iteration: out.summary.iteration,
      entries: (out.entries as Record<string, unknown>[]).map(normalizeEntry),
      openSignals: out.signals as BoardSignal[],
      documents: out.documents as BoardDocument[],
    };
  }

  async convergence(bb: string): Promise<Convergence> {
    const out = await this.call("bb_convergence", { blackboard_id: bb });
    return { converged: out.converged, blockers: out.blockers };
  }

  /** Advances the iteration. Never expires signals: open questions stay open until answered. */
  async iterate(bb: string): Promise<number> {
    return (await this.call("bb_iterate", { blackboard_id: bb, expire_stale: false })).iteration;
  }

  async snapshot(bb: string, label: string): Promise<string> {
    return (await this.call("bb_snapshot", { blackboard_id: bb, label })).path;
  }

  async exportHtml(bb: string, path: string): Promise<string> {
    return (await this.call("bb_export", { blackboard_id: bb, path: resolve(path) })).path;
  }
}
