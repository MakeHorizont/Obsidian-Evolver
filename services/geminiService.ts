
import { GoogleGenAI } from "@google/genai";
import { VaultState, AIResponse, FileNode, ChatMessage } from "../types";
import { getSystemInstruction } from "../constants";

// Generate a string representation of the tree for the AI
const generateTreeString = (nodes: FileNode[], depth = 0): string => {
  let result = "";
  for (const node of nodes) {
    const indent = "  ".repeat(depth);
    result += `${indent}- ${node.path} (${node.type})\n`;
    if (node.children) {
      result += generateTreeString(node.children, depth + 1);
    }
  }
  return result;
};

/**
 * Heuristic to find relevant folder content based on user prompt.
 */
const getRelevantContext = (prompt: string, state: VaultState): string => {
  let context = "";
  const words = prompt.split(/\s+/).map(w => w.toLowerCase().replace(/[^a-z0-9]/g, ''));
  
  // 1. Find user-requested folders
  const matchedFolders = Object.values(state.files).filter(f => 
    f.type === 'folder' && words.some(w => w.length > 3 && f.name.toLowerCase().includes(w))
  );

  // 2. ALWAYS include Meta-Cognition folder if it exists
  const metaFolder = Object.values(state.files).find(f => 
    f.type === 'folder' && f.name.toLowerCase() === '_project_cognition'
  );
  
  if (metaFolder && !matchedFolders.find(f => f.path === metaFolder.path)) {
    matchedFolders.push(metaFolder);
  }

  if (matchedFolders.length > 0) {
    context += "\n\n--- FOLDER CONTEXT ---\n";
    matchedFolders.forEach(folder => {
      context += `\n>> Folder: ${folder.path}\n`;
      // Find children files
      const children = Object.values(state.files).filter(f => 
        f.type === 'file' && f.path.startsWith(folder.path + '/') && f.content
      );
      
      // Limit to top files to save tokens
      children.slice(0, 10).forEach(child => {
        context += `[File: ${child.name}]\n${child.content?.slice(0, 3000)}\n----------------\n`;
      });
    });
  }
  return context;
};

const cleanJsonString = (str: string): string => {
  let cleaned = str.replace(/```json/gi, '').replace(/```/g, '');
  const firstOpen = cleaned.indexOf('{');
  const lastClose = cleaned.lastIndexOf('}');
  if (firstOpen !== -1 && lastClose !== -1 && lastClose > firstOpen) {
    cleaned = cleaned.substring(firstOpen, lastClose + 1);
  }
  return cleaned.trim();
};

export const evolveVault = async (
  prompt: string,
  currentState: VaultState,
  activeFilePath: string | null,
  chatHistory: ChatMessage[] = []
): Promise<AIResponse> => {
  if (!process.env.API_KEY) {
    throw new Error("API Key is missing. Please check your environment configuration.");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  // 1. Structure Context
  const treeStructure = generateTreeString(currentState.root);
  
  // 2. Active File Context
  let activeContent = "";
  if (activeFilePath && currentState.files[activeFilePath]) {
    activeContent = `\n\n=== CURRENTLY OPEN FILE (${activeFilePath}) ===\n${currentState.files[activeFilePath].content}\n==============================\n`;
  }

  // 3. Dynamic Folder Context (Includes _Project_Cognition)
  const relevantFolderContent = getRelevantContext(prompt, currentState);

  // 4. Chat History Context (Last 6 messages)
  const recentHistory = chatHistory.slice(-6).map(msg => `${msg.role.toUpperCase()}: ${msg.text}`).join('\n');

  // Generate dynamic system instruction based on project language
  const systemInstruction = getSystemInstruction(currentState.projectLanguage || 'English');

  const userMessage = `
    CURRENT PROJECT NAME: "${currentState.projectName}"
    PROJECT LANGUAGE: "${currentState.projectLanguage}"
    
    RECENT CHAT HISTORY:
    ${recentHistory}

    USER REQUEST (LATEST): "${prompt}"
    
    CURRENT VAULT STRUCTURE:
    ${treeStructure}

    ${activeContent}
    ${relevantFolderContent}

    INSTRUCTIONS:
    Execute the user's request. Discuss improvements in the 'summary' field.
    If the user just wants to chat, provide an empty "operations" array and answer in "summary".
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: userMessage,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        thinkingConfig: { thinkingBudget: 2048 }, 
        temperature: 0.2
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from AI");
    
    try {
      const cleanedText = cleanJsonString(text);
      const data = JSON.parse(cleanedText) as AIResponse;
      return data;
    } catch (parseError) {
      console.error("Failed to parse AI response as JSON:", text);
      throw new Error("AI response was not valid JSON. Please try again.");
    }

  } catch (error) {
    console.error("Gemini Error:", error);
    throw error;
  }
};
