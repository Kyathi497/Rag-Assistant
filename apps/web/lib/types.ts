export type Role = "ADMIN" | "EDITOR" | "VIEWER";
export type DocStatus = "UPLOADED" | "PROCESSING" | "READY" | "FAILED";
export type Visibility = "PUBLIC" | "DEPARTMENT" | "RESTRICTED";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  departmentId: string | null;
}

export interface DocumentItem {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocStatus;
  error: string | null;
  version: number;
  indexedVersion: number | null;
  visibility: Visibility;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  uploadedById: string;
  createdAt: string;
  updatedAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Citation {
  number: number;
  documentId: string;
  documentTitle: string;
  fileName: string;
  version: number;
  page: number | null;
  heading: string | null;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: Citation[] | null;
  createdAt: string;
  /** Client only: the request failed. */
  failed?: boolean;
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatReply {
  conversationId: string;
  messageId: string;
  answer: string;
  citations: Citation[];
}
