let folders = {};
let collapsedFolders = {};
let mainGridObserver = null;

// Słownik wielojęzyczności (i18n) z funkcją importu/eksportu
const i18n = {
  pl: {
    header: "Notatniki",
    keywords: ['źródł', 'źródło', 'źródła'],
    newFolder: "＋ Nowy Folder",
    promptName: "Podaj nazwę folderu:",
    addNotebook: "-- Dodaj notatnik --",
    removeNotebook: "-- Odłącz notatnik --",
    removeFolder: "Usuń folder",
    confirmRemove: "Czy chcesz usunąć folder \"{name}\"?",
    newNotebookBtn: "nowy notatnik",
    exportBtn: "📤 Eksportuj układ",
    importBtn: "📥 Importuj układ",
    exportAlert: "Twój kod układu został skopiowany do schowka!",
    importPrompt: "Wklej kod układu skopiowany z drugiej maszyny:",
    importSuccess: "Układ folderów został pomyślnie zaimportowany!",
    importError: "Nieprawidłowy kod układu!"
  },
  en: {
    header: "Notebooks",
    keywords: ['source', 'sources'],
    newFolder: "＋ New Folder",
    promptName: "Enter folder name:",
    addNotebook: "-- Add notebook --",
    removeNotebook: "-- Remove notebook --",
    removeFolder: "Delete folder",
    confirmRemove: "Do you want to delete folder \"{name}\"?",
    newNotebookBtn: "new notebook",
    exportBtn: "📤 Export layout",
    importBtn: "📥 Import layout",
    exportAlert: "Your layout code has been copied to the clipboard!",
    importPrompt: "Paste the layout code copied from the other machine:",
    importSuccess: "Folder layout imported successfully!",
    importError: "Invalid layout code!"
  }
};

let currentLang = i18n.pl;

// Pobranie danych z pamięci podręcznej
try {
  const savedFolders = localStorage.getItem('_gemini_folders_');
  if (savedFolders) folders = JSON.parse(savedFolders);

  const savedCollapsed = localStorage.getItem('_gemini_collapsed_');
  if (savedCollapsed) collapsedFolders = JSON.parse(savedCollapsed);
} catch (e) {
  console.error("Gemini Organizer: Problem z dostępem do pamięci podręcznej.", e);
}

function saveFolders() {
  localStorage.setItem('_gemini_folders_', JSON.stringify(folders));
}

function saveCollapsed() {
  localStorage.setItem('_gemini_collapsed_', JSON.stringify(collapsedFolders));
}

// Główna pętla monitorująca aplikację
setInterval(() => {
  if (!window.location.href.includes('/notebooks')) {
    const existingRoot = document.getElementById('gemini-folders-root');
    if (existingRoot) existingRoot.remove();
    if (mainGridObserver) {
      mainGridObserver.disconnect();
      mainGridObserver = null;
    }
    return;
  }

  const pageText = document.body.innerText || "";
  if (pageText.includes("Notebooks") && !pageText.includes("Notatniki")) {
    currentLang = i18n.en;
  } else {
    currentLang = i18n.pl;
  }

  let mainGrid = document.querySelector('[data-gemini-main-grid="true"]');
  
  if (!mainGrid) {
    const sampleCardText = Array.from(document.querySelectorAll('*')).find(el => 
      el.innerText && 
      currentLang.keywords.some(kw => el.innerText.toLowerCase().includes(kw)) &&
      el.children.length === 0 &&
      !el.closest('#gemini-folders-root')
    );

    if (sampleCardText) {
      let current = sampleCardText;
      while (current && current.parentElement && current.parentElement.children.length < 3 && current.parentElement.tagName !== 'BODY') {
        current = current.parentElement;
      }
      mainGrid = current.parentElement;
      if (mainGrid) {
        mainGrid.setAttribute('data-gemini-main-grid', 'true');
      }
    }
  }

  if (!mainGrid) {
    mainGrid = document.querySelector('gmat-grid') || 
               document.querySelector('main div[class*="grid"]') ||
               document.querySelector('[role="main"] div[class*="grid"]');
    if (mainGrid) mainGrid.setAttribute('data-gemini-main-grid', 'true');
  }

  if (!mainGrid) return;

  if (!mainGrid.hasAttribute('data-observed')) {
    mainGrid.setAttribute('data-observed', 'true');
    if (mainGridObserver) mainGridObserver.disconnect();

    mainGridObserver = new MutationObserver(() => {
      const activeMenu = document.querySelector('[role="menu"], [role="listbox"], .mat-mdc-menu-panel');
      if (activeMenu && activeMenu.clientHeight > 0) return;

      const r = document.getElementById('gemini-folders-root');
      const mg = document.querySelector('[data-gemini-main-grid="true"]');
      if (r && mg) trackAndShuffleCards(mg, r);
    });
    mainGridObserver.observe(mainGrid, { childList: true });
  }

  let root = document.getElementById('gemini-folders-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'gemini-folders-root';
    mainGrid.parentNode.insertBefore(root, mainGrid);
    
    root.innerHTML = `
      <div class="folders-action-bar" style="display: flex; gap: 12px; align-items: center;">
        <button class="gemini-btn-primary" id="addFolderBtn">${currentLang.newFolder}</button>
        <button class="gemini-btn-secondary" id="exportLayoutBtn">${currentLang.exportBtn}</button>
        <button class="gemini-btn-secondary" id="importLayoutBtn">${currentLang.importBtn}</button>
      </div>
      <div id="foldersListContainer"></div>
    `;

    // Akcja: Dodaj nowy folder
    root.querySelector('#addFolderBtn').addEventListener('click', () => {
      const name = prompt(currentLang.promptName);
      if (name && name.trim() && !folders[name.trim()]) {
        folders[name.trim()] = [];
        saveFolders();
        syncFolderContainers(root, mainGrid);
      }
    });

    // Akcja: Eksport układu (NOWOŚĆ)
    root.querySelector('#exportLayoutBtn').addEventListener('click', () => {
      const exportData = {
        folders: folders,
        collapsed: collapsedFolders
      };
      const jsonString = JSON.stringify(exportData);
      // Szybkie kodowanie do Base64, żeby kod ładnie wyglądał jako ciąg znaków
      const b64String = btoa(unescape(encodeURIComponent(jsonString)));
      
      navigator.clipboard.writeText(b64String).then(() => {
        alert(currentLang.exportAlert);
      }).catch(() => {
        // Fallback w razie problemów z uprawnieniami schowka
        prompt("Copy your layout code:", b64String);
      });
    });

    // Akcja: Import układu (NOWOŚĆ)
    root.querySelector('#importLayoutBtn').addEventListener('click', () => {
      const input = prompt(currentLang.importPrompt);
      if (!input || !input.trim()) return;

      try {
        const decodedJson = decodeURIComponent(escape(atob(input.trim())));
        const importedData = JSON.parse(decodedJson);

        if (importedData && typeof importedData.folders === 'object') {
          folders = importedData.folders;
          collapsedFolders = importedData.collapsed || {};
          saveFolders();
          saveCollapsed();
          alert(currentLang.importSuccess);
          window.location.reload(); // Pełne przeładowanie w celu odtworzenia czystego DOM
        } else {
          alert(currentLang.importError);
        }
      } catch (e) {
        alert(currentLang.importError);
      }
    });

    syncFolderContainers(root, mainGrid);
  }

  const activeMenu = document.querySelector('[role="menu"], [role="listbox"], .mat-mdc-menu-panel');
  if (!activeMenu || activeMenu.clientHeight === 0) {
    trackAndShuffleCards(mainGrid, root);
  }
}, 250);

function syncFolderContainers(root, mainGrid) {
  const container = root.querySelector('#foldersListContainer');
  
  Array.from(container.children).forEach(el => {
    const fName = el.getAttribute('data-folder-name');
    if (!folders[fName]) {
      const grid = el.querySelector('.gemini-folder-grid');
      if (grid && mainGrid) {
        Array.from(grid.children).forEach(card => mainGrid.appendChild(card));
      }
      el.remove();
    }
  });

  Object.keys(folders).forEach(folderName => {
    let folderWrapper = container.querySelector(`.gemini-folder-box[data-folder-name="${folderName}"]`);
    if (!folderWrapper) {
      folderWrapper = document.createElement('div');
      folderWrapper.className = 'gemini-folder-box';
      folderWrapper.setAttribute('data-folder-name', folderName);

      const isCollapsed = collapsedFolders[folderName] || false;

      folderWrapper.innerHTML = `
        <div class="gemini-folder-header">
          <div class="folder-title-side">
            <button class="gemini-btn-collapse" data-folder="${folderName}">${isCollapsed ? '▶' : '▼'}</button>
            <span class="folder-icon">📁</span>
            <span class="folder-text-name">${folderName}</span>
            <div class="folder-move-arrows">
              <button class="gemini-btn-move" data-dir="up" data-folder="${folderName}">▲</button>
              <button class="gemini-btn-move" data-dir="down" data-folder="${folderName}">▼</button>
            </div>
          </div>
          <div class="folder-actions-side">
            <select class="gemini-dropdown-select" data-folder="${folderName}">
              <option value="">${currentLang.addNotebook}</option>
            </select>
            <select class="gemini-dropdown-remove" data-folder="${folderName}">
              <option value="">${currentLang.removeNotebook}</option>
            </select>
            <button class="gemini-btn-danger">${currentLang.removeFolder}</button>
          </div>
        </div>
        <div class="gemini-folder-grid ${isCollapsed ? 'collapsed' : ''}"></div>
      `;

      folderWrapper.querySelector('.gemini-btn-collapse').addEventListener('click', (e) => {
        const fName = e.target.getAttribute('data-folder');
        collapsedFolders[fName] = !collapsedFolders[fName];
        saveCollapsed();
        
        e.target.innerText = collapsedFolders[fName] ? '▶' : '▼';
        const grid = folderWrapper.querySelector('.gemini-folder-grid');
        if (grid) grid.classList.toggle('collapsed', collapsedFolders[fName]);
      });

      folderWrapper.querySelectorAll('.gemini-btn-move').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const dir = e.target.getAttribute('data-dir');
          const fName = e.target.getAttribute('data-folder');
          const keys = Object.keys(folders);
          const index = keys.indexOf(fName);

          if (dir === 'up' && index > 0) {
            [keys[index], keys[index - 1]] = [keys[index - 1], keys[index]];
          } else if (dir === 'down' && index < keys.length - 1) {
            [keys[index], keys[index + 1]] = [keys[index + 1], keys[index]];
          } else {
            return;
          }

          const newFolders = {};
          keys.forEach(k => { newFolders[k] = folders[k]; });
          folders = newFolders;
          saveFolders();
          
          syncFolderContainers(root, mainGrid);
          trackAndShuffleCards(mainGrid, root);
        });
      });

      folderWrapper.querySelector('.gemini-btn-danger').addEventListener('click', () => {
        if (confirm(currentLang.confirmRemove.replace('{name}', folderName))) {
          delete folders[folderName];
          delete collapsedFolders[folderName];
          saveFolders();
          saveCollapsed();
          syncFolderContainers(root, mainGrid);
        }
      });

      folderWrapper.querySelector('.gemini-dropdown-select').addEventListener('change', (e) => {
        const selectedTitle = e.target.value;
        if (selectedTitle) {
          Object.keys(folders).forEach(f => {
            folders[f] = folders[f].filter(t => t !== selectedTitle);
          });
          folders[folderName].push(selectedTitle);
          saveFolders();
          e.target.value = "";
          trackAndShuffleCards(mainGrid, root);
        }
      });

      folderWrapper.querySelector('.gemini-dropdown-remove').addEventListener('change', (e) => {
        const selectedTitle = e.target.value;
        if (selectedTitle) {
          folders[folderName] = folders[folderName].filter(t => t !== selectedTitle);
          saveFolders();
          e.target.value = "";
          trackAndShuffleCards(mainGrid, root);
        }
      });
    }

    container.appendChild(folderWrapper);
  });
}

function getCardTitle(card) {
  const text = card.innerText || "";
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  for (let line of lines) {
    if (currentLang.keywords.some(kw => line.toLowerCase().includes(kw))) continue;
    if (line.length <= 2) continue; 
    if (line.toLowerCase().includes(currentLang.newNotebookBtn)) continue;
    return line;
  }
  return null;
}

function trackAndShuffleCards(mainGrid, root) {
  if (mainGridObserver) mainGridObserver.disconnect();

  const allFolderGrids = root.querySelectorAll('.gemini-folder-grid');
  let allCards = Array.from(mainGrid.children);
  allFolderGrids.forEach(fg => {
    allCards = allCards.concat(Array.from(fg.children));
  });

  const cardMap = {};
  const allTitles = new Set();

  allCards.forEach(card => {
    const title = getCardTitle(card);
    if (title) {
      allTitles.add(title);
      cardMap[title] = card;
    }
  });

  const allAssignedTitles = new Set();
  Object.values(folders).forEach(list => {
    list.forEach(t => allAssignedTitles.add(t));
  });

  const dropdowns = root.querySelectorAll('.gemini-dropdown-select');
  dropdowns.forEach(select => {
    const currentOptions = Array.from(select.options).map(o => o.value).filter(v => v !== "");
    const expectedOptions = [];
    
    allTitles.forEach(title => {
      if (!allAssignedTitles.has(title)) expectedOptions.push(title);
    });

    if (currentOptions.length !== expectedOptions.length || !currentOptions.every(val => expectedOptions.includes(val))) {
      let optionsHtml = `<option value="">${currentLang.addNotebook}</option>`;
      expectedOptions.forEach(title => {
        optionsHtml += `<option value="${title}">${title}</option>`;
      });
      select.innerHTML = optionsHtml;
    }
  });

  const removeDropdowns = root.querySelectorAll('.gemini-dropdown-remove');
  removeDropdowns.forEach(select => {
    const currentFolder = select.getAttribute('data-folder');
    const elementsInThisFolder = folders[currentFolder] || [];
    const currentOptions = Array.from(select.options).map(o => o.value).filter(v => v !== "");

    if (currentOptions.length !== elementsInThisFolder.length || !currentOptions.every(val => elementsInThisFolder.includes(val))) {
      let optionsHtml = `<option value="">${currentLang.removeNotebook}</option>`;
      elementsInThisFolder.forEach(title => {
        optionsHtml += `<option value="${title}">${title}</option>`;
      });
      select.innerHTML = optionsHtml;
    }
  });

  Object.keys(folders).forEach(folderName => {
    const folderBox = root.querySelector(`.gemini-folder-box[data-folder-name="${folderName}"]`);
    if (!folderBox) return;
    const folderGrid = folderBox.querySelector('.gemini-folder-grid');
    if (!folderGrid) return;

    folders[folderName].forEach(title => {
      const matchingCard = cardMap[title];
      if (matchingCard && matchingCard.parentElement !== folderGrid) {
        folderGrid.appendChild(matchingCard);
      }
    });
  });

  allTitles.forEach(title => {
    if (!allAssignedTitles.has(title)) {
      const matchingCard = cardMap[title];
      if (matchingCard && matchingCard.parentElement !== mainGrid) {
        mainGrid.appendChild(matchingCard);
      }
    }
  });

  if (mainGridObserver && mainGrid) {
    mainGridObserver.observe(mainGrid, { childList: true });
  }
}