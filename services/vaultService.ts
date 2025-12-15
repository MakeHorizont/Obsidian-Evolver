
import { FileNode, VaultState, VaultHistory } from '../types';
import JSZip from 'jszip';
import FileSaver from 'file-saver';

// Helper to create a deep copy of the state
export const cloneState = (state: VaultState): VaultState => {
  return JSON.parse(JSON.stringify(state));
};

// Robust path normalizer
export const normalizePath = (path: string): string => {
  return path
    .replace(/\\/g, '/') // Convert backslashes
    .replace(/^\/+|\/+$/g, '') // Remove leading/trailing slashes
    .trim();
};

/**
 * Rebuilds the hierarchical tree from a flat map of files.
 */
export const buildTreeFromFlat = (files: Record<string, FileNode>): FileNode[] => {
  const root: FileNode[] = [];
  const folderMap: Record<string, FileNode> = {};

  // 1. Create nodes for all explicit files/folders in the map
  Object.values(files).forEach(f => {
    folderMap[f.path] = { 
      ...f, 
      children: f.type === 'folder' ? [] : undefined 
    };
  });

  // 2. Process every path to ensure parent folders exist (implicit creation)
  Object.keys(files).forEach(path => {
    const parts = path.split('/');
    let currentPath = '';

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      const parentPath = currentPath;
      currentPath = currentPath ? `${currentPath}/${part}` : part;

      if (!folderMap[currentPath]) {
        folderMap[currentPath] = {
          name: part,
          path: currentPath,
          type: 'folder',
          children: []
        };
      }
    }
  });

  // 3. Assemble the tree
  Object.values(folderMap).forEach(node => {
    const parts = node.path.split('/');
    if (parts.length === 1) {
      root.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = folderMap[parentPath];
      if (parent) {
        if (!parent.children) parent.children = [];
        if (!parent.children.find(c => c.path === node.path)) {
          parent.children.push(node);
        }
      } else {
        root.push(node);
      }
    }
  });

  // 4. Sort
  const sortNodes = (nodes: FileNode[]) => {
    nodes.sort((a, b) => {
      if (a.type === b.type) return a.name.localeCompare(b.name);
      return a.type === 'folder' ? -1 : 1;
    });
    nodes.forEach(n => {
      if (n.children) sortNodes(n.children);
    });
  };

  sortNodes(root);
  return root;
};

// Heuristic to detect language from text content
const detectLanguage = (text: string): string => {
  const cyrillic = /[а-яА-ЯёЁ]/;
  const chinese = /[\u4e00-\u9fa5]/;
  const hindi = /[\u0900-\u097F]/;
  const spanish = /[áéíóúñ]/i;

  if (chinese.test(text)) return 'Chinese';
  if (cyrillic.test(text)) return 'Russian';
  if (hindi.test(text)) return 'Hindi';
  if (spanish.test(text)) return 'Spanish';
  return 'English';
};

export const processZipImport = async (file: File): Promise<VaultState> => {
  const zip = new JSZip();
  let projectName = file.name.replace(/\.zip$/i, '');
  projectName = projectName.split('_v')[0];

  const loadedZip = await zip.loadAsync(file, {
    decodeFileName: (bytes: Uint8Array) => {
      try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch (e) {
        try { return new TextDecoder("ibm866").decode(bytes); }
        catch (e2) {
           try { return new TextDecoder("windows-1251").decode(bytes); }
           catch (e3) { return new TextDecoder("utf-8").decode(bytes); }
        }
      }
    }
  });

  const files: Record<string, FileNode> = {};
  let totalContent = "";

  for (const [relativePath, zipEntryRaw] of Object.entries(loadedZip.files)) {
    const zipEntry = zipEntryRaw as any;
    if (relativePath.startsWith('__MACOSX') || relativePath.includes('.DS_Store')) continue;

    const normalizedPath = normalizePath(relativePath);
    if (!normalizedPath) continue;

    const isFolder = zipEntry.dir;
    const name = normalizedPath.split('/').pop() || '';
    
    let content = '';
    if (!isFolder) {
      if (name.endsWith('.md') || name.endsWith('.txt')) {
        content = await zipEntry.async('string');
        if (totalContent.length < 5000) totalContent += content + " ";
      } else if (name.endsWith('.json') || name.endsWith('.canvas')) {
        content = await zipEntry.async('string');
      } else {
        content = '[Binary File]';
      }
    }

    files[normalizedPath] = {
      name,
      path: normalizedPath,
      type: isFolder ? 'folder' : 'file',
      content: isFolder ? undefined : content,
      children: isFolder ? [] : undefined
    };
  }

  // Detect language based on sampled content
  const detectedLang = detectLanguage(totalContent);

  return {
    projectName: projectName || "Obsidian_Project",
    projectLanguage: detectedLang,
    files,
    root: buildTreeFromFlat(files),
    versionId: crypto.randomUUID(),
    timestamp: Date.now()
  };
};

const addStateToZipFolder = (folder: JSZip | null, state: VaultState) => {
  if (!folder) return;
  Object.values(state.files).forEach(file => {
    if (file.type === 'file' && file.content) {
      folder.file(file.path, file.content);
    } else if (file.type === 'folder') {
      folder.folder(file.path);
    }
  });
};

const getFormattedDateTime = () => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${year}_${hours}.${mins}`;
}

export const createZipExport = async (state: VaultState, versionCount: number) => {
  const zip = new JSZip();
  addStateToZipFolder(zip, state);
  
  const blob = await zip.generateAsync({ type: 'blob' });
  const saveAs = (FileSaver as any).saveAs || FileSaver;
  
  const safeName = state.projectName.replace(/[^a-z0-9а-яё\-_\s]/gi, '_').trim();
  const dateStr = getFormattedDateTime();
  const fileName = `${safeName}_v${versionCount}_${dateStr}.zip`;
  
  saveAs(blob, fileName);
};

export const createHistoryZipExport = async (history: VaultHistory) => {
  const zip = new JSZip();
  const dateStr = getFormattedDateTime();
  
  const latestFolder = zip.folder("LATEST_VERSION");
  addStateToZipFolder(latestFolder, history.present);

  const historyFolder = zip.folder("HISTORY_ARCHIVE");
  if (historyFolder) {
    history.past.forEach((state, index) => {
      const verFolder = historyFolder.folder(`v${index}`);
      addStateToZipFolder(verFolder, state);
    });
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const saveAs = (FileSaver as any).saveAs || FileSaver;
  
  const safeName = history.present.projectName.replace(/[^a-z0-9а-яё\-_\s]/gi, '_').trim();
  saveAs(blob, `${safeName}_Full_History_${dateStr}.zip`);
};
