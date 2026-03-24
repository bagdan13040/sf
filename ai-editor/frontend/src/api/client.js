import axios from 'axios';

const API_BASE = 'http://localhost:5000/api';

export const documentAPI = {
  listDocuments: () =>
    axios.get(`${API_BASE}/documents`),

  getDocument: (name) =>
    axios.get(`${API_BASE}/documents/${name}`),

  createDocument: (name, content) =>
    axios.post(`${API_BASE}/documents`, { name, content }),

  updateDocument: (name, content) =>
    axios.put(`${API_BASE}/documents/${name}`, { content }),

  deleteDocument: (name) =>
    axios.delete(`${API_BASE}/documents/${name}`),

  importFile: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return axios.post(`${API_BASE}/import/file`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  }
};

export const fileAPI = {
  getTree: () =>
    axios.get(`${API_BASE}/tree`),

  createDocument: (name, content, folder = '') =>
    axios.post(`${API_BASE}/documents`, { name, content, folder }),

  createFolder: (path) =>
    axios.post(`${API_BASE}/folders`, { path }),

  deleteFolder: (path) =>
    axios.delete(`${API_BASE}/folders`, { data: { path } }),

  renameItem: (path, newName) =>
    axios.patch(`${API_BASE}/rename`, { path, new_name: newName }),

  moveItem: (path, targetDir) =>
    axios.post(`${API_BASE}/move`, { path, target_dir: targetDir }),
};

export const searchAPI = (query, webSearch = true, temperature = 1.0, systemPrompt = '', model = '', history = []) =>
  axios.post(`${API_BASE}/search`, {
    query,
    web_search: webSearch,
    temperature,
    system_prompt: systemPrompt,
    model,
    history,
  });

export const workspaceAPI = {
  list: () =>
    axios.get(`${API_BASE}/workspaces`),

  add: (path) =>
    axios.post(`${API_BASE}/workspaces`, { path }),

  remove: (id) =>
    axios.delete(`${API_BASE}/workspaces/${id}`),

  getFile: (absPath) =>
    axios.get(`${API_BASE}/workspaces/file`, { params: { path: absPath } }),

  saveFile: (absPath, content) =>
    axios.put(`${API_BASE}/workspaces/file`, { path: absPath, content }),

  openInSystem: (absPath) =>
    axios.post(`${API_BASE}/workspaces/file/open`, { path: absPath }),
};


export const textfileAPI = {
  getText: (absPath) =>
    axios.get(`${API_BASE}/workspaces/file/raw`, { params: { path: absPath }, responseType: 'text' }),

  saveText: (absPath, text) =>
    axios.put(`${API_BASE}/workspaces/file/raw`, text, {
      params: { path: absPath },
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    }),
};

export const plagiarismAPI = {
  check: (text, referenceTexts) =>
    axios.post(`${API_BASE}/plagiarism/check`, {
      text,
      reference_texts: referenceTexts,
    }),

  compare: (text1, text2) =>
    axios.post(`${API_BASE}/plagiarism/compare`, {
      text1,
      text2,
    }),

  searchPapers: (query, limit = 5) =>
    axios.post(`${API_BASE}/plagiarism/search-papers`, {
      query,
      limit,
    }),

  checkAgainstPapers: (text, query, limit = 5) =>
    axios.post(`${API_BASE}/plagiarism/check-against-papers`, {
      text,
      query,
      limit,
    }),
};

export const autocompleteAPI = {
  getCompletion: (textBefore, textAfter, language = '', fileType = 'text', signal) =>
    axios.post(`${API_BASE}/autocomplete`, {
      text_before: textBefore,
      text_after: textAfter,
      language,
      file_type: fileType,
    }, { signal }),
};
