
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { VaultState, VaultHistory, FileNode, AIResponse, ChatMessage } from './types';
import { processZipImport, createZipExport, createHistoryZipExport, buildTreeFromFlat, cloneState, normalizePath } from './services/vaultService';
import { evolveVault } from './services/geminiService';
import FileExplorer from './components/FileExplorer';
import GraphView from './components/GraphView';
import { 
  Upload, Download, Undo, Redo, Send, 
  FileText, Activity, Save, Loader2, Menu, X, Edit3, Globe, HelpCircle, FolderPlus, FilePlus, MoreVertical, MessageSquare
} from 'lucide-react';
import { getTranslation, LANGUAGES, LanguageCode } from './services/i18n';

const INITIAL_STATE: VaultState = {
  projectName: 'New_Project',
  projectLanguage: 'English',
  files: {},
  root: [],
  versionId: 'init',
  timestamp: Date.now()
};

export default function App() {
  // --- State ---
  const [history, setHistory] = useState<VaultHistory>({
    past: [],
    present: INITIAL_STATE,
    future: []
  });
  
  const [activePath, setActivePath] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [viewMode, setViewMode] = useState<'editor' | 'graph'>('editor');
  
  // Chat & AI State
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(false);

  // Drag State
  const [dragActive, setDragActive] = useState(false);
  const [isInternalDrag, setIsInternalDrag] = useState(false); 
  
  const [showHelp, setShowHelp] = useState(false);
  
  // Creation Modal State (Root)
  const [rootCreation, setRootCreation] = useState<{ type: 'file' | 'folder', name: string } | null>(null);

  // UI State
  const [isSidebarOpen, setIsSidebarOpen] = useState(true); 
  const [isMobile, setIsMobile] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  
  // Localization State
  const [uiLang, setUiLang] = useState<LanguageCode>(() => {
    return (localStorage.getItem('uiLang') as LanguageCode) || 'en';
  });
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const t = getTranslation(uiLang);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  // Responsive Check 
  const prevWidthRef = useRef(window.innerWidth);

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const wasMobile = prevWidthRef.current < 768;
      const isNowMobile = width < 768;

      setIsMobile(isNowMobile);

      if (wasMobile !== isNowMobile) {
         if (isNowMobile) setIsSidebarOpen(false);
         else setIsSidebarOpen(true);
      }
      
      prevWidthRef.current = width;
    };

    if (window.innerWidth < 768) {
        setIsMobile(true);
        setIsSidebarOpen(false);
    } else {
        setIsMobile(false);
        setIsSidebarOpen(true);
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Scroll chat to bottom when history changes
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatHistory, isChatOpen]);

  const changeUiLanguage = (code: LanguageCode) => {
    setUiLang(code);
    localStorage.setItem('uiLang', code);
    setIsLangMenuOpen(false);
  };

  // --- Actions ---

  const commitState = useCallback((newState: VaultState) => {
    setHistory(prev => ({
      past: [...prev.past, prev.present],
      present: newState,
      future: []
    }));
  }, []);

  const handleUndo = () => {
    if (history.past.length === 0) return;
    const previous = history.past[history.past.length - 1];
    const newPast = history.past.slice(0, -1);
    setHistory({
      past: newPast,
      present: previous,
      future: [history.present, ...history.future]
    });
  };

  const handleRedo = () => {
    if (history.future.length === 0) return;
    const next = history.future[0];
    const newFuture = history.future.slice(1);
    setHistory({
      past: [...history.past, history.present],
      present: next,
      future: newFuture
    });
  };

  const handleProjectNameChange = (newName: string) => {
    const newState = cloneState(history.present);
    newState.projectName = newName;
    setHistory(prev => ({...prev, present: {...prev.present, projectName: newName}}));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (files[0].name.endsWith('.zip')) {
      try {
        const newState = await processZipImport(files[0]);
        commitState(newState);
        setChatHistory(prev => [...prev, { role: 'model', text: `${t.status.imported}: ${newState.projectName}`, timestamp: Date.now() }]);
        setIsChatOpen(true);
      } catch (err) {
        alert("Error importing ZIP");
      }
    } else {
      const currentState = cloneState(history.present);
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const text = await file.text();
        const path = file.webkitRelativePath || file.name;
        currentState.files[path] = {
          name: file.name,
          path: path,
          type: 'file',
          content: text
        };
      }
      currentState.root = buildTreeFromFlat(currentState.files);
      currentState.versionId = crypto.randomUUID();
      commitState(currentState);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isInternalDrag) return;
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isInternalDrag) {
      setDragActive(false);
      return;
    }
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
       if (file.name.endsWith('.zip')) {
         const newState = await processZipImport(file);
         commitState(newState);
       } else {
          const currentState = cloneState(history.present);
          for (let i=0; i < e.dataTransfer.files.length; i++) {
             const f = e.dataTransfer.files[i];
             const text = await f.text();
             currentState.files[f.name] = {
               name: f.name,
               path: f.name,
               type: 'file',
               content: text
             };
          }
          currentState.root = buildTreeFromFlat(currentState.files);
          commitState(currentState);
       }
    }
  };

  const handleManualOperation = (op: { action: string, path: string, type?: 'file'|'folder', newName?: string }) => {
    const newState = cloneState(history.present);
    const normalizedPath = normalizePath(op.path);

    if (op.action === 'create') {
      if (newState.files[normalizedPath]) {
        alert("File/Folder already exists!");
        return;
      }
      newState.files[normalizedPath] = {
        name: normalizedPath.split('/').pop() || '',
        path: normalizedPath,
        type: op.type || 'file',
        content: op.type === 'file' ? '' : undefined
      };
    } else if (op.action === 'delete') {
      Object.keys(newState.files).forEach(k => {
        if (k === normalizedPath || k.startsWith(normalizedPath + '/')) {
          delete newState.files[k];
        }
      });
      if (activePath === normalizedPath) setActivePath(null);
    } else if ((op.action === 'rename' || op.action === 'move') && op.newName) {
      const newPath = normalizePath(op.newName);
      const oldPrefix = normalizedPath + '/';
      const newPrefix = newPath + '/';
      
      const file = newState.files[normalizedPath];
      if (file) {
        delete newState.files[normalizedPath];
        file.path = newPath;
        file.name = newPath.split('/').pop() || '';
        newState.files[newPath] = file;

        Object.keys(newState.files).forEach(k => {
          if (k.startsWith(oldPrefix)) {
            const child = newState.files[k];
            delete newState.files[k];
            child.path = k.replace(oldPrefix, newPrefix);
            newState.files[child.path] = child;
          }
        });
      }
      if (activePath === normalizedPath) setActivePath(newPath);
    }

    newState.root = buildTreeFromFlat(newState.files);
    commitState(newState);
  };

  const handleAIEvolve = async () => {
    if (!prompt.trim()) return;
    setIsProcessing(true);
    setIsChatOpen(true);
    
    // Add user message to history
    const userMsg: ChatMessage = { role: 'user', text: prompt, timestamp: Date.now() };
    const updatedHistory = [...chatHistory, userMsg];
    setChatHistory(updatedHistory);
    setPrompt('');

    try {
      const response = await evolveVault(prompt, history.present, activePath, updatedHistory);
      
      const newState = cloneState(history.present);
      let changesCount = 0;

      response.operations.forEach(op => {
        const normalizedPath = normalizePath(op.path);
        
        if (op.action === 'create' || op.action === 'update') {
          if (op.path && op.content !== undefined) {
             const name = normalizedPath.split('/').pop() || 'untitled';
             newState.files[normalizedPath] = {
               name,
               path: normalizedPath,
               type: 'file',
               content: op.content
             };
             changesCount++;
          }
        } else if (op.action === 'delete') {
          delete newState.files[normalizedPath];
          changesCount++;
        } else if (op.action === 'move' || op.action === 'rename') {
          if (normalizedPath && op.newPath && newState.files[normalizedPath]) {
             const newPath = normalizePath(op.newPath);
             const file = newState.files[normalizedPath];
             delete newState.files[normalizedPath];
             file.path = newPath;
             file.name = newPath.split('/').pop() || file.name;
             newState.files[newPath] = file;
             changesCount++;
          }
        }
      });

      newState.root = buildTreeFromFlat(newState.files);
      newState.versionId = crypto.randomUUID();
      newState.timestamp = Date.now();
      
      commitState(newState);
      
      // Add model response to history
      setChatHistory(prev => [...prev, { 
        role: 'model', 
        text: response.summary + (changesCount > 0 ? `\n\n(Applied ${changesCount} operations)` : ''), 
        timestamp: Date.now() 
      }]);

    } catch (err) {
      console.error(err);
      setChatHistory(prev => [...prev, { role: 'model', text: "Critical Error: Failed to evolve the vault. Please check console.", timestamp: Date.now() }]);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleManualEdit = (newContent: string) => {
    if (!activePath) return;
    const newState = cloneState(history.present);
    if (newState.files[activePath]) {
      newState.files[activePath].content = newContent;
      setHistory(prev => ({ ...prev, present: newState }));
    }
  };
  
  const handleManualSave = () => {
     commitState(cloneState(history.present));
     setChatHistory(prev => [...prev, { role: 'model', text: t.status.saved, timestamp: Date.now() }]);
  };

  const handleNodeSelect = (path: string) => {
    setActivePath(path);
    if (isMobile) setIsSidebarOpen(false); 
  };

  const activeFile = activePath ? history.present.files[activePath] : null;

  const handleRootOperation = (action: string) => {
      if (action === 'addFile') {
         setRootCreation({ type: 'file', name: 'Untitled.md' });
      } else if (action === 'addFolder') {
         setRootCreation({ type: 'folder', name: 'New Folder' });
      }
  };

  const submitRootCreation = () => {
     if (rootCreation && rootCreation.name.trim()) {
        handleManualOperation({ action: 'create', path: rootCreation.name, type: rootCreation.type });
     }
     setRootCreation(null);
  };

  return (
    <div 
      className="h-screen w-screen bg-[#0f0f12] text-gray-200 flex flex-col font-sans overflow-hidden"
      onDragEnter={handleDrag}
    >
      {/* Help Modal */}
      {showHelp && (
         <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={() => setShowHelp(false)}>
           <div className="bg-[#1a1a20] border border-gray-700 p-6 rounded-lg max-w-2xl w-full text-gray-300 shadow-2xl overflow-y-auto max-h-[80vh]" onClick={e => e.stopPropagation()}>
             <h2 className="text-xl font-bold text-indigo-400 mb-4">Manual & Instructions</h2>
             <ul className="list-disc pl-5 space-y-2 text-sm">
               <li><strong>Context:</strong> The AI now understands your chat history and the project language.</li>
               <li><strong>Rename:</strong> The rename window is now keyboard-friendly on mobile.</li>
               <li><strong>Canvas:</strong> Generated .canvas files will now respect the project language.</li>
             </ul>
             <button onClick={() => setShowHelp(false)} className="mt-6 bg-indigo-600 px-4 py-2 rounded text-white w-full">Close</button>
           </div>
         </div>
      )}

      {/* Root Creation Modal */}
      {rootCreation && (
        <div 
          className="fixed inset-0 z-[100] bg-black/80 flex justify-center backdrop-blur-sm"
          onClick={(e) => { e.stopPropagation(); setRootCreation(null); }}
        >
           <div 
             className="absolute top-[15%] w-full max-w-sm p-4"
             onClick={e => e.stopPropagation()}
           >
             <div className="bg-[#1e1e24] p-5 rounded-xl border border-indigo-500 shadow-2xl flex flex-col gap-4">
                <div className="flex justify-between items-center">
                   <h3 className="text-sm font-bold text-indigo-400 uppercase tracking-wide">
                     {rootCreation.type === 'file' ? t.contextMenu.newFile : t.contextMenu.newFolder}
                   </h3>
                </div>
                
                <div className="flex justify-between gap-2">
                   <button onClick={() => setRootCreation(null)} className="flex-1 py-2 text-xs bg-gray-700 hover:bg-gray-600 rounded text-gray-300 uppercase font-bold tracking-wider">{t.contextMenu.cancel}</button>
                   <button onClick={submitRootCreation} className="flex-1 py-2 text-xs bg-indigo-600 hover:bg-indigo-500 rounded text-white font-bold tracking-wider uppercase">{t.contextMenu.save}</button>
                </div>

                <input 
                   autoFocus
                   className="bg-gray-900 border border-gray-600 text-white px-4 py-3 rounded text-lg outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-mono"
                   value={rootCreation.name}
                   onChange={(e) => setRootCreation({ ...rootCreation, name: e.target.value })}
                   onKeyDown={(e) => { if(e.key === 'Enter') submitRootCreation(); if(e.key === 'Escape') setRootCreation(null); }}
                   onFocus={(e) => e.target.select()}
                />
             </div>
           </div>
        </div>
      )}

      {dragActive && (
        <div 
          className="absolute inset-0 z-50 bg-indigo-900/40 backdrop-blur-sm border-4 border-dashed border-indigo-400 flex items-center justify-center"
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          <div className="text-2xl font-bold text-white pointer-events-none relative flex flex-col items-center gap-4">
             <span>{t.actions.dragDrop}</span>
          </div>
          <button 
             onClick={() => setDragActive(false)} 
             className="absolute top-8 right-8 p-2 bg-black/50 hover:bg-black/80 rounded-full text-white pointer-events-auto"
          >
             <X size={32} />
          </button>
        </div>
      )}

      {/* Header */}
      <header className="h-14 border-b border-gray-800 bg-[#16161a] flex items-center justify-between px-3 md:px-4 shrink-0 select-none z-20 relative">
        <div className="flex items-center gap-2 md:gap-4 overflow-hidden">
          <button 
            className="md:hidden p-1 hover:bg-gray-700 rounded"
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          >
            {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <div className="font-bold text-indigo-400 tracking-wider flex items-center gap-2 shrink-0">
            <Activity size={18} /> 
            <span className="hidden lg:inline">{t.appTitle}</span>
          </div>

          <div className="flex items-center gap-2 group ml-2">
            {isEditingName ? (
              <input 
                type="text" 
                value={history.present.projectName}
                onChange={(e) => handleProjectNameChange(e.target.value)}
                onBlur={() => setIsEditingName(false)}
                onKeyDown={(e) => e.key === 'Enter' && setIsEditingName(false)}
                placeholder={t.placeholders.enterProjectName}
                className="bg-gray-800 border border-indigo-500 rounded px-2 py-0.5 text-sm text-white focus:outline-none w-32 md:w-48"
                autoFocus
              />
            ) : (
              <div 
                onClick={() => setIsEditingName(true)}
                className="flex items-center gap-2 cursor-pointer hover:bg-gray-800 px-2 py-1 rounded transition-colors"
              >
                <span className="font-medium text-sm text-gray-300 truncate max-w-[100px] md:max-w-[200px]">
                  {history.present.projectName}
                </span>
                <Edit3 size={12} className="text-gray-500 opacity-0 group-hover:opacity-100" />
              </div>
            )}
            <span className="text-[10px] text-gray-600 border border-gray-700 px-1 rounded hidden xl:inline">
              {history.present.projectLanguage}
            </span>
          </div>
          
          <div className="h-6 w-[1px] bg-gray-700 mx-1 md:mx-2 hidden sm:block"></div>
          
          <div className="flex gap-1 hidden sm:flex">
            <button onClick={handleUndo} title={t.actions.undo} disabled={history.past.length === 0} className="p-1.5 hover:bg-gray-700 rounded disabled:opacity-30"> <Undo size={18} /> </button>
            <button onClick={handleRedo} title={t.actions.redo} disabled={history.future.length === 0} className="p-1.5 hover:bg-gray-700 rounded disabled:opacity-30"> <Redo size={18} /> </button>
            <button onClick={handleManualSave} title={t.actions.save} className="p-1.5 hover:bg-gray-700 rounded text-green-400"> <Save size={18} /> </button>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          <button onClick={() => setShowHelp(true)} className="p-1.5 hover:bg-gray-700 rounded text-gray-400 hover:text-white" title="Help">
             <HelpCircle size={18} />
          </button>
          <div className="relative">
            <button 
              onClick={() => setIsLangMenuOpen(!isLangMenuOpen)}
              className="p-1.5 hover:bg-gray-700 rounded text-gray-400 hover:text-white"
            >
              <Globe size={18} />
            </button>
            {isLangMenuOpen && (
              <div className="absolute top-full right-0 mt-2 w-40 bg-[#1e1e24] border border-gray-700 rounded shadow-xl py-1 z-50 max-h-64 overflow-y-auto custom-scrollbar">
                {LANGUAGES.map(lang => (
                  <button
                    key={lang.code}
                    onClick={() => changeUiLanguage(lang.code)}
                    className={`w-full text-left px-4 py-2 text-sm hover:bg-indigo-900/50 ${uiLang === lang.code ? 'text-indigo-400' : 'text-gray-300'}`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center gap-1 md:gap-2 px-2 md:px-3 py-1.5 bg-gray-800 hover:bg-gray-700 rounded cursor-pointer text-xs font-medium border border-gray-700">
            <Upload size={14} />
            <span className="hidden sm:inline">{t.actions.import}</span>
            <input type="file" onChange={handleFileUpload} className="hidden" multiple accept=".zip,.md,.canvas,.json,.txt" />
          </label>
          
          <button 
            onClick={() => createZipExport(history.present, history.past.length)}
            className="flex items-center gap-1 md:gap-2 px-2 md:px-3 py-1.5 bg-indigo-900 hover:bg-indigo-800 rounded text-xs font-medium border border-indigo-700 text-indigo-100">
            <Download size={14} />
            <span className="hidden sm:inline">{t.actions.export}</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* Sidebar */}
        <aside 
          className={`
            absolute md:relative z-10 
            h-full w-64 bg-[#111114] border-r border-gray-800 flex flex-col
            transition-transform duration-300 ease-in-out
            ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:hidden'}
          `}
        >
          <div className="p-3 text-xs font-bold text-gray-500 uppercase tracking-wider flex justify-between items-center group">
            <span>{t.sidebar.explorer}</span>
            <div className="flex gap-2">
               <button onClick={() => handleRootOperation('addFile')} title="New Root File" className="hover:text-white"><FilePlus size={14}/></button>
               <button onClick={() => handleRootOperation('addFolder')} title="New Root Folder" className="hover:text-white"><FolderPlus size={14}/></button>
               <span className="text-[10px] text-gray-600">{t.sidebar.version}{history.past.length}</span>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar pb-4">
             <FileExplorer 
               nodes={history.present.root} 
               onSelect={handleNodeSelect} 
               onOperation={handleManualOperation}
               activePath={activePath} 
               t={t}
               onInternalDragStatus={setIsInternalDrag}
             />
             {history.present.root.length === 0 && (
               <div className="p-4 text-center text-gray-600 text-sm mt-10">
                 {t.actions.dragDrop}
               </div>
             )}
          </div>
        </aside>

        {isMobile && isSidebarOpen && (
          <div 
            className="absolute inset-0 bg-black/50 z-0"
            onClick={() => setIsSidebarOpen(false)}
          ></div>
        )}

        {/* Main Content */}
        <main className="flex-1 flex flex-col bg-[#0f0f12] relative w-full min-w-0">
          
          <div className="flex items-center border-b border-gray-800 bg-[#16161a] shrink-0">
            <button 
              onClick={() => setViewMode('editor')}
              className={`px-4 py-2 text-sm flex items-center gap-2 border-b-2 transition-colors ${viewMode === 'editor' ? 'border-indigo-500 text-indigo-100' : 'border-transparent text-gray-500 hover:text-gray-300'}`}
            >
              <FileText size={14} /> {t.actions.editor}
            </button>
            <button 
               onClick={() => setViewMode('graph')}
               className={`px-4 py-2 text-sm flex items-center gap-2 border-b-2 transition-colors ${viewMode === 'graph' ? 'border-indigo-500 text-indigo-100' : 'border-transparent text-gray-500 hover:text-gray-300'}`}
            >
              <Activity size={14} /> {t.actions.graph}
            </button>
          </div>

          <div className="flex-1 overflow-hidden relative">
            {viewMode === 'editor' ? (
              activeFile ? (
                <textarea 
                  className="w-full h-full bg-[#0f0f12] text-gray-300 p-4 md:p-8 font-mono text-sm resize-none focus:outline-none leading-relaxed"
                  value={activeFile.content || ''}
                  onChange={(e) => handleManualEdit(e.target.value)}
                  placeholder={t.placeholders.fileContent}
                />
              ) : (
                 <div className="flex items-center justify-center h-full text-gray-600 select-none px-4 text-center">
                   {t.status.empty}
                 </div>
              )
            ) : (
              <GraphView vault={history.present} onNodeClick={handleNodeSelect} />
            )}
          </div>

          {/* AI CHAT AREA */}
          <div className={`bg-[#1a1a20] border-t border-gray-700 shadow-2xl shrink-0 z-20 flex flex-col transition-all duration-300 ${isChatOpen ? 'h-[350px]' : 'h-auto'}`}>
            
            {/* Chat Toggle / Status Line */}
            <div 
              className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-gray-800 border-b border-gray-700/50"
              onClick={() => setIsChatOpen(!isChatOpen)}
            >
              <div className="flex items-center gap-2 text-xs text-gray-400 font-mono">
                 <MessageSquare size={14} className={isChatOpen ? "text-indigo-400" : "text-gray-500"} />
                 {chatHistory.length > 0 ? (
                    <span className="truncate max-w-[200px] md:max-w-none">
                      {chatHistory[chatHistory.length - 1].role === 'model' ? "AI: " : "You: "}
                      {chatHistory[chatHistory.length - 1].text.slice(0, 50)}...
                    </span>
                 ) : (
                    <span>Chat with Architect...</span>
                 )}
              </div>
              <div className="text-[10px] text-gray-600 uppercase tracking-widest">{isChatOpen ? "Hide Log" : "Show Log"}</div>
            </div>

            {/* Expanded Chat History */}
            {isChatOpen && (
              <div 
                ref={chatContainerRef}
                className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#141418] custom-scrollbar"
              >
                 {chatHistory.map((msg, idx) => (
                    <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                       <div className={`max-w-[85%] rounded-lg p-3 text-sm whitespace-pre-wrap ${
                          msg.role === 'user' 
                            ? 'bg-indigo-900/40 text-indigo-100 border border-indigo-500/30' 
                            : 'bg-gray-800 text-gray-300 border border-gray-700'
                       }`}>
                          <div className="text-[10px] font-bold opacity-50 mb-1 uppercase">{msg.role === 'user' ? 'You' : 'Architect'}</div>
                          {msg.text}
                       </div>
                    </div>
                 ))}
                 {isProcessing && (
                    <div className="flex justify-start">
                       <div className="bg-gray-800 text-gray-300 rounded-lg p-3 flex items-center gap-2">
                          <Loader2 size={16} className="animate-spin text-indigo-400" />
                          <span className="text-xs italic">Constructing logic...</span>
                       </div>
                    </div>
                 )}
              </div>
            )}

            {/* Input Area */}
            <div className="p-3 md:p-4 bg-[#1a1a20]">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isProcessing && handleAIEvolve()}
                    placeholder={t.placeholders.prompt}
                    className="w-full bg-gray-900 border border-gray-700 text-gray-200 rounded-md py-3 pl-3 pr-10 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 outline-none placeholder-gray-600 text-sm"
                    disabled={isProcessing}
                  />
                </div>
                <button
                  onClick={handleAIEvolve}
                  disabled={!prompt.trim() || isProcessing}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-800 disabled:text-gray-500 text-white px-3 md:px-4 rounded-md transition-all font-medium flex items-center gap-2 shrink-0"
                >
                  <span className="hidden md:inline">{t.actions.evolve}</span>
                  <Send size={16} />
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
