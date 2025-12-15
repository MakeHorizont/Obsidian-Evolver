
import React, { useState } from 'react';
import { FileNode } from '../types';
import { Folder, FileText, ChevronRight, ChevronDown, Image as ImageIcon, Box, MoreVertical, FolderPlus, FilePlus, Edit2, Trash2, ArrowRightLeft } from 'lucide-react';
import { en } from '../locales/en'; // Default fallback type

interface FileExplorerProps {
  nodes: FileNode[];
  onSelect: (path: string) => void;
  onOperation: (op: { action: string, path: string, type?: 'file'|'folder', newName?: string }) => void;
  activePath: string | null;
  depth?: number;
  t: typeof en; // Translations object
  onInternalDragStatus?: (isDragging: boolean) => void;
}

const FileExplorer: React.FC<FileExplorerProps> = ({ nodes, onSelect, onOperation, activePath, depth = 0, t, onInternalDragStatus }) => {
  if (!nodes || nodes.length === 0) return null;

  return (
    <div className="pl-2">
      {nodes.map((node) => (
        <FileNodeItem 
          key={node.path} 
          node={node} 
          onSelect={onSelect} 
          onOperation={onOperation}
          activePath={activePath} 
          depth={depth} 
          t={t}
          onInternalDragStatus={onInternalDragStatus}
        />
      ))}
    </div>
  );
};

const FileNodeItem: React.FC<{ 
  node: FileNode; 
  onSelect: (path: string) => void; 
  onOperation: (op: any) => void;
  activePath: string | null;
  depth: number;
  t: typeof en;
  onInternalDragStatus?: (isDragging: boolean) => void;
}> = ({ node, onSelect, onOperation, activePath, depth, t, onInternalDragStatus }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(node.name);
  
  // Creation State
  const [isCreating, setIsCreating] = useState<{ type: 'file' | 'folder', name: string } | null>(null);

  const [showMenu, setShowMenu] = useState(false);
  const isActive = activePath === node.path;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isEditing) return;
    if (node.type === 'folder') {
      setIsOpen(!isOpen);
    } else {
      onSelect(node.path);
    }
  };

  const handleMenuToggle = (e: React.MouseEvent) => {
    e.preventDefault(); 
    e.stopPropagation(); // CRITICAL: Stop propagation so we don't select the node and close sidebar
    setShowMenu(!showMenu);
  };

  const handleAction = (action: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowMenu(false);
    
    if (action === 'rename') {
      setIsEditing(true);
    } else if (action === 'delete') {
      if (confirm(`${t.contextMenu.confirmDelete} ${node.name}?`)) {
        onOperation({ action: 'delete', path: node.path });
      }
    } else if (action === 'addFile') {
      setIsCreating({ type: 'file', name: 'Untitled.md' });
      setIsOpen(true); // Open folder so user sees new item
    } else if (action === 'addFolder') {
      setIsCreating({ type: 'folder', name: 'New Folder' });
      setIsOpen(true);
    } else if (action === 'move') {
      const newPath = prompt(t.contextMenu.promptNewPath, node.path);
      if (newPath && newPath !== node.path) {
         onOperation({ action: 'move', path: node.path, newName: newPath });
      }
    }
  };

  const submitRename = () => {
    if (editName !== node.name && editName.trim()) {
      // Calculate new path
      const parts = node.path.split('/');
      parts.pop();
      const newPath = parts.join('/') + (parts.length > 0 ? '/' : '') + editName;
      onOperation({ action: 'rename', path: node.path, newName: newPath });
    }
    setIsEditing(false);
  };

  const submitCreation = () => {
    if (isCreating && isCreating.name.trim()) {
       onOperation({ action: 'create', path: `${node.path}/${isCreating.name}`, type: isCreating.type });
    }
    setIsCreating(null);
  };

  const handleDragStart = (e: React.DragEvent) => {
    e.stopPropagation();
    if (onInternalDragStatus) onInternalDragStatus(true);
    e.dataTransfer.setData("text/plain", node.path);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragEnd = (e: React.DragEvent) => {
    if (onInternalDragStatus) onInternalDragStatus(false);
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (node.type === 'folder') {
      e.dataTransfer.dropEffect = "move";
      e.currentTarget.classList.add('bg-indigo-900/30');
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.classList.remove('bg-indigo-900/30');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onInternalDragStatus) onInternalDragStatus(false);
    e.currentTarget.classList.remove('bg-indigo-900/30');
    const sourcePath = e.dataTransfer.getData("text/plain");
    
    if (node.type === 'folder' && sourcePath && sourcePath !== node.path) {
      // Don't drop into self or children
      if (!node.path.startsWith(sourcePath)) {
        const fileName = sourcePath.split('/').pop();
        const newPath = `${node.path}/${fileName}`;
        onOperation({ action: 'move', path: sourcePath, newName: newPath });
      }
    }
  };

  const getIcon = () => {
    if (node.type === 'folder') return isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />;
    if (node.name.endsWith('.canvas')) return <Box size={14} className="text-orange-400" />;
    if (node.name.match(/\.(png|jpg|jpeg|gif|svg)$/)) return <ImageIcon size={14} className="text-purple-400" />;
    return <FileText size={14} className="text-gray-400" />;
  };

  return (
    <>
    <div className="relative group">
      <div 
        className={`
          flex items-center gap-2 py-1 px-2 rounded cursor-pointer select-none text-sm transition-colors relative
          ${isActive ? 'bg-indigo-900/50 text-indigo-200' : 'text-gray-300 hover:bg-gray-800'}
        `}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={handleClick}
        draggable={!isEditing}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <span className="opacity-70 flex-shrink-0">{getIcon()}</span>
        
        <div className="flex-1 truncate flex items-center gap-2">
            {node.type === 'folder' && <Folder size={14} className="text-yellow-600/80 mr-1 flex-shrink-0" />}
            <span className="truncate">{node.name}</span>
        </div>

        {/* Action Menu Trigger */}
        <button 
            onClick={handleMenuToggle}
            className={`p-1 hover:bg-gray-600 rounded text-gray-400 ${showMenu ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}
        >
            <MoreVertical size={12} />
        </button>
      </div>

      {/* Context Menu */}
      {showMenu && (
        <div className="absolute right-2 top-8 z-50 bg-[#1e1e24] border border-gray-700 rounded shadow-xl py-1 w-36 flex flex-col">
          <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setShowMenu(false); }}></div>
          <div className="relative z-50 flex flex-col">
            {node.type === 'folder' && (
              <>
                <button onClick={(e) => handleAction('addFile', e)} className="px-3 py-1.5 hover:bg-indigo-900/50 text-left text-xs flex items-center gap-2 text-gray-300">
                  <FilePlus size={12} /> {t.contextMenu.newFile}
                </button>
                <button onClick={(e) => handleAction('addFolder', e)} className="px-3 py-1.5 hover:bg-indigo-900/50 text-left text-xs flex items-center gap-2 text-gray-300">
                  <FolderPlus size={12} /> {t.contextMenu.newFolder}
                </button>
                <div className="h-[1px] bg-gray-700 my-1"></div>
              </>
            )}
            <button onClick={(e) => handleAction('rename', e)} className="px-3 py-1.5 hover:bg-indigo-900/50 text-left text-xs flex items-center gap-2 text-gray-300">
              <Edit2 size={12} /> {t.contextMenu.rename}
            </button>
            <button onClick={(e) => handleAction('move', e)} className="px-3 py-1.5 hover:bg-indigo-900/50 text-left text-xs flex items-center gap-2 text-gray-300">
              <ArrowRightLeft size={12} /> {t.contextMenu.move}
            </button>
            <button onClick={(e) => handleAction('delete', e)} className="px-3 py-1.5 hover:bg-red-900/30 text-left text-xs flex items-center gap-2 text-red-400">
              <Trash2 size={12} /> {t.contextMenu.delete}
            </button>
          </div>
        </div>
      )}

      {isOpen && node.children && (
        <FileExplorer 
          nodes={node.children} 
          onSelect={onSelect} 
          onOperation={onOperation}
          activePath={activePath} 
          depth={depth + 1} 
          t={t}
          onInternalDragStatus={onInternalDragStatus}
        />
      )}
    </div>

    {/* RENAME MODAL */}
    {isEditing && (
        <div 
          className="fixed inset-0 z-[100] bg-black/80 flex justify-center backdrop-blur-sm"
          onClick={(e) => { e.stopPropagation(); setIsEditing(false); }}
        >
           <div 
             className="absolute top-[15%] w-full max-w-sm p-4"
             onClick={e => e.stopPropagation()}
           >
             <div className="bg-[#1e1e24] p-5 rounded-xl border border-indigo-500 shadow-2xl flex flex-col gap-4">
                <div className="flex justify-between items-center">
                   <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wide">{t.contextMenu.renameNode}</h3>
                   <span className="text-xs text-gray-500 font-mono">.md</span>
                </div>
                
                <div className="flex justify-between gap-2">
                   <button onClick={() => setIsEditing(false)} className="flex-1 py-2 text-xs bg-gray-700 hover:bg-gray-600 rounded text-gray-300 uppercase font-bold tracking-wider">{t.contextMenu.cancel}</button>
                   <button onClick={submitRename} className="flex-1 py-2 text-xs bg-indigo-600 hover:bg-indigo-500 rounded text-white font-bold tracking-wider uppercase">{t.contextMenu.save}</button>
                </div>

                <input 
                   autoFocus
                   className="bg-gray-900 border border-gray-600 text-white px-4 py-3 rounded text-lg outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-mono"
                   value={editName}
                   onChange={(e) => setEditName(e.target.value)}
                   onKeyDown={(e) => { if(e.key === 'Enter') submitRename(); if(e.key === 'Escape') setIsEditing(false); }}
                   onFocus={(e) => e.target.select()}
                />
             </div>
           </div>
        </div>
    )}

    {/* CREATION MODAL (Nested) */}
    {isCreating && (
        <div 
          className="fixed inset-0 z-[100] bg-black/80 flex justify-center backdrop-blur-sm"
          onClick={(e) => { e.stopPropagation(); setIsCreating(null); }}
        >
           <div 
             className="absolute top-[15%] w-full max-w-sm p-4"
             onClick={e => e.stopPropagation()}
           >
             <div className="bg-[#1e1e24] p-5 rounded-xl border border-indigo-500 shadow-2xl flex flex-col gap-4">
                <div className="flex justify-between items-center">
                   <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wide">
                      {isCreating.type === 'file' ? t.contextMenu.newFile : t.contextMenu.newFolder}
                   </h3>
                </div>
                
                <div className="flex justify-between gap-2">
                   <button onClick={() => setIsCreating(null)} className="flex-1 py-2 text-xs bg-gray-700 hover:bg-gray-600 rounded text-gray-300 uppercase font-bold tracking-wider">{t.contextMenu.cancel}</button>
                   <button onClick={submitCreation} className="flex-1 py-2 text-xs bg-indigo-600 hover:bg-indigo-500 rounded text-white font-bold tracking-wider uppercase">{t.contextMenu.save}</button>
                </div>

                <input 
                   autoFocus
                   className="bg-gray-900 border border-gray-600 text-white px-4 py-3 rounded text-lg outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-mono"
                   value={isCreating.name}
                   onChange={(e) => setIsCreating({ ...isCreating, name: e.target.value })}
                   onKeyDown={(e) => { if(e.key === 'Enter') submitCreation(); if(e.key === 'Escape') setIsCreating(null); }}
                   onFocus={(e) => e.target.select()}
                />
             </div>
           </div>
        </div>
    )}
    </>
  );
};

export default FileExplorer;
