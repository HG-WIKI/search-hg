<script type='text/javascript'>
//<![CDATA[
let searchIndex = [];
let filteredResults = [];
let currentPage = 0;
const MAX_RECENT = 5;
const MAX_RESULTS_PER_PAGE = 10;

// ========== CONFIGURACIÓN: WEBS A INDEXAR ==========
const WEBS_TO_INDEX = [
    {
        name: 'HG Wiki',
        url: 'https://www.hectorgonzalez.ar/feeds/posts/default?max-results=500',
        enabled: true
    },
    {
        name: 'Página de Esteban', 
        url: 'https://www.estebandomina.com.ar/blog-feed.xml',
        enabled: true
    }
];
// ===================================================

// Función híbrida para cargar datos (Atom y RSS)
async function loadSingleWebData(webConfig) {
    if (!webConfig.enabled) return [];
    
    try {
        console.log(`Intentando cargar: ${webConfig.name}`);
        const response = await fetch(webConfig.url);
        const text = await response.text();
        const xml = new DOMParser().parseFromString(text, 'text/xml');
        
        // Detectar formato: Atom (Blogger) usa 'entry', RSS usa 'item'
        const isAtom = xml.querySelector('entry') !== null;
        const entries = isAtom ? xml.querySelectorAll('entry') : xml.querySelectorAll('item');
        
        return Array.from(entries).map(entry => {
            let title = '', url = '', content = '', categories = [], thumbnail = '';

            if (isAtom) {
                // Mapeo para Blogger (Atom)
                title = entry.querySelector('title')?.textContent || '';
                url = entry.querySelector('link[rel="alternate"]')?.getAttribute('href') || '';
                content = entry.querySelector('content')?.textContent || entry.querySelector('summary')?.textContent || '';
                categories = Array.from(entry.querySelectorAll('category')).map(cat => cat.getAttribute('term') || '');
            } else {
                // Mapeo para RSS (Esteban Dómina / Otros)
                title = entry.querySelector('title')?.textContent || '';
                url = entry.querySelector('link')?.textContent || '';
                content = entry.querySelector('description')?.textContent || '';
                categories = Array.from(entry.querySelectorAll('category')).map(cat => cat.textContent || '');
            }
            
            // Extracción de imagen destacada
            const imgMatch = content.match(/<img[^>]+src="([^">]+)"/);
            if (imgMatch) thumbnail = imgMatch[1];
            
            return {
                title: title,
                normalizedTitle: normalizeText(title),
                content: stripHtml(content),
                url: url,
                labels: categories,
                normalizedLabels: categories.map(l => normalizeText(l)),
                thumbnail: thumbnail,
                source: webConfig.name 
            };
        });
    } catch(e) { 
        console.error(`Error en ${webConfig.name}:`, e); 
        return [];
    }
}

// Función principal de carga
async function loadBlogData() {
    const resultsDiv = document.getElementById('hgResults');
    if (resultsDiv) resultsDiv.innerHTML = '<p style="text-align:center; padding:40px; color:#999;">🔄 Sincronizando bibliotecas...</p>';
    
    const allPromises = WEBS_TO_INDEX.map(web => loadSingleWebData(web));
    const allResults = await Promise.all(allPromises);
    
    searchIndex = allResults.flat();
    console.log(`✅ Índice total: ${searchIndex.length} artículos.`);
    
    displayRecentSearches();
    
    if (resultsDiv) {
        resultsDiv.innerHTML = searchIndex.length > 0 ? '' : '<p style="text-align:center; padding:40px; color:#999;">⚠️ No se pudieron cargar los artículos.</p>';
    }
}

function performSearch() {
    const input = document.getElementById('hgSearch');
    const rawQuery = input.value.trim();
    const resultsDiv = document.getElementById('hgResults');
    const clearContainer = document.getElementById('clearContainer');
    const extras = document.getElementById('searchExtras');
    
    if (clearContainer) clearContainer.style.display = rawQuery.length > 0 ? 'flex' : 'none';
    if (extras) extras.style.display = 'flex'; 

    if (rawQuery.length < 2) {
        resultsDiv.innerHTML = '';
        filteredResults = [];
        return;
    }
    
    const queryNorm = normalizeText(rawQuery);
    const terms = queryNorm.split(/\s+/).filter(t => t.length >= 2);
    
    filteredResults = searchIndex.map(item => {
        let score = 0;
        if (item.normalizedTitle.includes(queryNorm)) score += 1000;
        if (item.normalizedLabels.some(label => label.includes(queryNorm))) score += 500;
        for (const term of terms) {
            if (item.normalizedTitle.includes(term)) score += 50;
        }
        return { ...item, score };
    }).filter(item => item.score > 0).sort((a, b) => b.score - a.score);

    currentPage = 0;
    renderResults();
}

function renderResults() {
    const resultsDiv = document.getElementById('hgResults');
    if (filteredResults.length === 0) {
        resultsDiv.innerHTML = '<p style="text-align:center; padding:40px; color:#999;">📖 No hay coincidencias en las bibliotecas.</p>';
        return;
    }

    const start = currentPage * MAX_RESULTS_PER_PAGE;
    const end = start + MAX_RESULTS_PER_PAGE;
    const paginatedItems = filteredResults.slice(start, end);
    const totalPages = Math.ceil(filteredResults.length / MAX_RESULTS_PER_PAGE);

    let html = `<div style="margin-bottom:15px; font-weight:bold; border-bottom: 2px solid #1a472a; color:#1a472a; padding-bottom:5px; display:flex; justify-content:space-between; font-family: 'PT Serif', serif;">
        <span>🔍 Resultados (${filteredResults.length})</span>
        <span style="font-size:12px; color:#666;">Pág. ${currentPage + 1} de ${totalPages}</span>
    </div>`;
    
    html += paginatedItems.map(item => `
        <div style="padding:15px 0; border-bottom:1px solid #eee; cursor:pointer;" 
             onclick="saveSearch('${document.getElementById('hgSearch').value.replace(/'/g, "\\'")}'); window.open('${item.url}', '_blank')">
            <div style="display:flex; gap:15px; flex-wrap:wrap;">
                ${item.thumbnail ? `<div style="flex-shrink:0;"><img src="${item.thumbnail}" style="width:80px; height:60px; object-fit:cover; border-radius:6px;"></div>` : ''}
                <div style="flex:1;">
                    <strong style="color: #1a472a; font-size: 18px; font-family: 'PT Serif', serif;">${item.title}</strong>
                    <span style="font-size:10px; background:#e9ecef; color:#666; padding:2px 8px; border-radius:4px; margin-left:8px; vertical-align:middle;">📌 ${item.source}</span>
                    <div style="margin-top:5px;">
                        ${item.labels.slice(0,5).map(l => `<span style="font-size:10px; background:#f0f4f1; color:#1a472a; padding:2px 6px; border-radius:4px; margin-right:4px; border:1px solid #d1dbd3;">${l}</span>`).join('')}
                    </div>
                    <p style="font-size:14px; color:#555; margin-top:8px; line-height:1.4;">${item.content.substring(0, 140)}...</p>
                </div>
            </div>
        </div>`).join('');

    if (totalPages > 1) {
        html += `<div style="display:flex; justify-content:center; align-items:center; gap:30px; margin-top:20px; padding:10px;">
            <button onclick="changePage(-1)" ${currentPage === 0 ? 'disabled' : ''} style="background:none; border:none; cursor:pointer; font-size:16px; color:${currentPage === 0 ? '#ccc' : '#1a472a'};">← Anterior</button>
            <button onclick="changePage(1)" ${currentPage === totalPages - 1 ? 'disabled' : ''} style="background:none; border:none; cursor:pointer; font-size:16px; color:${currentPage === totalPages - 1 ? '#ccc' : '#1a472a'};">Siguiente →</button>
        </div>`;
    }
    resultsDiv.innerHTML = html;
}

function changePage(step) {
    currentPage += step;
    renderResults();
    window.scrollTo({ top: document.querySelector('.hg-search-section').offsetTop - 20, behavior: 'smooth' });
}

function clearSearch() {
    document.getElementById('hgSearch').value = '';
    document.getElementById('clearContainer').style.display = 'none';
    document.getElementById('hgResults').innerHTML = '';
    filteredResults = [];
}

function displayRecentSearches() {
    const recentContainer = document.getElementById('recentSearches');
    if (!recentContainer) return;
    const history = JSON.parse(localStorage.getItem('hg_history') || '[]');
    if (history.length === 0) return;
    recentContainer.innerHTML = '<span style="color:#aaa">Recientes:</span> ' + history.map(term => 
        `<span style="cursor:pointer; text-decoration:underline; color:#1a472a; margin: 0 3px;" onclick="executeRecent('${term.replace(/'/g, "\\\\'")}')">${term}</span>`
    ).join('');
}

function saveSearch(term) {
    const cleanTerm = term.trim();
    if (cleanTerm.length < 2) return;
    let history = JSON.parse(localStorage.getItem('hg_history') || '[]');
    history = history.filter(t => t.toLowerCase() !== cleanTerm.toLowerCase());
    history.unshift(cleanTerm);
    localStorage.setItem('hg_history', JSON.stringify(history.slice(0, MAX_RECENT)));
    displayRecentSearches();
}

function executeRecent(term) {
    const input = document.getElementById('hgSearch');
    if (input) { input.value = term; performSearch(); }
}

const normalizeText = (text) => text ? text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || '';
}

let searchTimeout;
document.addEventListener('DOMContentLoaded', () => {
    const inputEl = document.getElementById('hgSearch');
    if (inputEl) {
        inputEl.addEventListener('input', () => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(performSearch, 300);
        });
    }
    loadBlogData();
});
//]]>
</script>