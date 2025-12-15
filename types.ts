
export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  content?: string; // Content is null for folders or binary files (initially)
  children?: FileNode[];
  parentId?: string | null;
}

export interface VaultState {
  projectName: string;
  projectLanguage: string; // The language the content is written in (e.g., 'Russian', 'English')
  files: Record<string, FileNode>;
  root: FileNode[];
  versionId: string;
  timestamp: number;
}

export interface VaultHistory {
  past: VaultState[];
  present: VaultState;
  future: VaultState[];
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export interface AIRequestPayload {
  userPrompt: string;
  currentStructure: string;
  activeFileContent?: string;
  relevantContext?: string;
}

export interface AIOperation {
  action: 'create' | 'update' | 'delete' | 'rename' | 'move';
  path: string;
  content?: string;
  newPath?: string;
  reasoning: string;
}

export interface AIResponse {
  operations: AIOperation[];
  summary: string;
}

export interface GraphNode {
  id: string;
  group: number;
  val: number;
  index?: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  index?: number;
}
