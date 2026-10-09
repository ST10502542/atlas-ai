import { blob, index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import { ROLES } from "@/server/rbac";
import { user } from "./auth-schema";

export * from "./auth-schema";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
const ms = (name: string) => integer(name, { mode: "timestamp_ms" });

export const workspace = sqliteTable("workspace", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("UTC"),
  createdAt: createdAt(),
});

const wsId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

export const member = sqliteTable(
  "member",
  {
    id: id(),
    workspaceId: wsId(),
    // unique: one workspace per user
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("member_workspace_idx").on(t.workspaceId)],
);

export const invite = sqliteTable("invite", {
  id: id(),
  workspaceId: wsId(),
  tokenHash: text("token_hash").notNull().unique(), // sha256 hex; the raw token is never stored
  role: text("role", { enum: ["admin", "member"] }).notNull(),
  createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
  usedByUserId: text("used_by_user_id"),
  expiresAt: ms("expires_at").notNull(),
  usedAt: ms("used_at"),
  revokedAt: ms("revoked_at"),
  createdAt: createdAt(),
});

export const collection = sqliteTable(
  "collection",
  {
    id: id(),
    workspaceId: wsId(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(), // lowercased trimmed name: case-insensitive uniqueness
    description: text("description"),
    membersCanView: integer("members_can_view", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [unique("collection_workspace_name_key").on(t.workspaceId, t.nameKey)],
);

export const collectionMember = sqliteTable(
  "collection_member",
  {
    workspaceId: wsId(),
    collectionId: text("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.userId] }), index("collection_member_ws_user_idx").on(t.workspaceId, t.userId)],
);

export const DOC_EXTS = ["pdf", "docx", "txt", "md"] as const;
export const DOC_STATUSES = ["processing", "ready", "failed"] as const;
export const document = sqliteTable(
  "document",
  {
    id: id(),
    workspaceId: wsId(),
    collectionId: text("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    uploaderId: text("uploader_id").references(() => user.id, { onDelete: "set null" }),
    uploaderName: text("uploader_name").notNull(), // snapshot
    originalName: text("original_name").notNull(),
    storedName: text("stored_name").notNull(),
    mimeType: text("mime_type").notNull(),
    ext: text("ext", { enum: DOC_EXTS }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    contentHash: text("content_hash").notNull(), // sha256 hex
    status: text("status", { enum: DOC_STATUSES }).notNull().default("processing"),
    failureReason: text("failure_reason"),
    ingestId: text("ingest_id"),
    pageCount: integer("page_count"),
    embedModel: text("embed_model"),
    textContent: text("text_content"), // docx/txt/md only
    summaryJson: text("summary_json"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("document_collection_hash").on(t.collectionId, t.contentHash),
    index("document_ws_status_idx").on(t.workspaceId, t.status),
  ],
);

export const chunk = sqliteTable(
  "chunk",
  {
    // integer PK so FTS5 external content has a stable rowid
    id: integer("id").primaryKey({ autoIncrement: true }),
    workspaceId: wsId(),
    documentId: text("document_id")
      .notNull()
      .references(() => document.id, { onDelete: "cascade" }),
    ord: integer("ord").notNull(),
    page: integer("page"),
    charStart: integer("char_start").notNull(),
    charEnd: integer("char_end").notNull(),
    text: text("text").notNull(),
    embedding: blob("embedding", { mode: "buffer" }).notNull(), // Float32 LE
    embedModel: text("embed_model").notNull(),
  },
  (t) => [index("chunk_document_idx").on(t.documentId), index("chunk_workspace_idx").on(t.workspaceId)],
);

export const AGENT_KEYS = ["hr", "legal", "support", "technical"] as const;
export const agent = sqliteTable(
  "agent",
  {
    id: id(),
    workspaceId: wsId(),
    key: text("key", { enum: AGENT_KEYS }).notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    instructions: text("instructions").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("agent_workspace_key").on(t.workspaceId, t.key)],
);

export const agentCollection = sqliteTable(
  "agent_collection",
  {
    workspaceId: wsId(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    collectionId: text("collection_id")
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.agentId, t.collectionId] })],
);

export const conversation = sqliteTable(
  "conversation",
  {
    id: id(),
    workspaceId: wsId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    agentId: text("agent_id").references(() => agent.id, { onDelete: "set null" }),
    agentName: text("agent_name"), // snapshot; null = All documents
    title: text("title").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("conversation_ws_user_updated_idx").on(t.workspaceId, t.userId, t.updatedAt)],
);

export const ANSWER_MODES = ["extractive", "local-ai"] as const;
export const message = sqliteTable(
  "message",
  {
    id: id(),
    workspaceId: wsId(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    mode: text("mode", { enum: ANSWER_MODES }),
    answered: integer("answered", { mode: "boolean" }),
    citationsJson: text("citations_json"),
    createdAt: createdAt(),
  },
  (t) => [index("message_conversation_created_idx").on(t.conversationId, t.createdAt)],
);

/** Usage events. Never stores question text. */
export const askEvent = sqliteTable(
  "ask_event",
  {
    id: id(),
    workspaceId: wsId(),
    userId: text("user_id").notNull(), // no FK: events survive member removal
    agentName: text("agent_name"),
    answered: integer("answered", { mode: "boolean" }).notNull(),
    mode: text("mode", { enum: ANSWER_MODES }).notNull(),
    latencyMs: integer("latency_ms").notNull(),
    citedDocsJson: text("cited_docs_json").notNull(), // [{id,name}]
    createdAt: createdAt(),
  },
  (t) => [index("ask_event_ws_created_idx").on(t.workspaceId, t.createdAt)],
);

/** Every table carrying workspaceId. */
export const TENANT_TABLES = [
  member,
  invite,
  collection,
  collectionMember,
  document,
  chunk,
  agent,
  agentCollection,
  conversation,
  message,
  askEvent,
] as const;
