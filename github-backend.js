// STPL CMS - GitHub Backend Integration v2
// Uses GitHub Issues API as free, reliable backend
// Configured for: projectsprojects16-cmyk / stpl-cms-backend

const CONFIG = {
    OWNER: 'projectsprojects16-cmyk',
    REPO: 'stpl-cms-backend',
    TOKEN: localStorage.getItem('github_token') || '',
    TOKEN_EXPIRY: localStorage.getItem('github_token_expiry') || null,

    LABELS: {
        COMPLAINTS: 'complaint',
        INVENTORY: 'inventory',
        HOSTEL: 'hostel',
        SIGNUP_REQUESTS: 'signup-request',
        USERS: 'user-data'
    }
};

// ==================== TOKEN MANAGEMENT ====================

/**
 * Check if token is expired or about to expire
 */
function checkTokenStatus() {
    if (!CONFIG.TOKEN) return 'missing';
    if (!CONFIG.TOKEN_EXPIRY) return 'unknown';

    const expiryDate = new Date(CONFIG.TOKEN_EXPIRY);
    const now = new Date();
    const daysUntilExpiry = Math.floor((expiryDate - now) / (1000 * 60 * 60 * 24));

    if (daysUntilExpiry < 0) return 'expired';
    if (daysUntilExpiry <= 7) return 'expiring_soon';
    return 'valid';
}

/**
 * Show token status to user
 */
function showTokenStatus() {
    const status = checkTokenStatus();
    const statusEl = document.getElementById('tokenStatus');

    if (!statusEl) return;

    switch(status) {
        case 'missing':
            statusEl.innerHTML = '⚠️ <span style="color:#F59E0B">GitHub token not configured</span>';
            break;
        case 'expired':
            statusEl.innerHTML = '❌ <span style="color:#DC2626">Token expired! Please generate a new one.</span>';
            break;
        case 'expiring_soon':
            const days = Math.floor((new Date(CONFIG.TOKEN_EXPIRY) - new Date()) / (1000 * 60 * 60 * 24));
            statusEl.innerHTML = `⏰ <span style="color:#F59E0B">Token expires in ${days} days. Please renew soon.</span>`;
            break;
        case 'valid':
            statusEl.innerHTML = '✅ <span style="color:#10B981">GitHub backend connected</span>';
            break;
        case 'unknown':
            statusEl.innerHTML = '⚠️ <span style="color:#F59E0B">Token status unknown. Working...</span>';
            break;
    }
}

/**
 * Set GitHub Token with expiry tracking
 */
function setGitHubToken(token, expiryDate = null) {
    if (!token || token.length < 10) {
        console.error('Invalid GitHub token');
        return false;
    }

    localStorage.setItem('github_token', token);
    CONFIG.TOKEN = token;

    // Store expiry date if provided
    if (expiryDate) {
        localStorage.setItem('github_token_expiry', expiryDate);
        CONFIG.TOKEN_EXPIRY = expiryDate;
    }

    // Test the token immediately
    testToken().then(valid => {
        if (valid) {
            console.log('✅ GitHub token verified successfully');
        } else {
            console.error('❌ Token verification failed');
        }
    });

    return true;
}

/**
 * Test if token is working
 */
async function testToken() {
    try {
        const response = await fetch(`https://api.github.com/repos/${CONFIG.OWNER}/${CONFIG.REPO}`, {
            headers: {
                'Authorization': `token ${CONFIG.TOKEN}`,
                'Accept': 'application/vnd.github.v3+json'
            }
        });

        if (response.status === 401) {
            console.error('Token is invalid or expired');
            return false;
        }

        return response.ok;
    } catch (error) {
        console.error('Token test failed:', error);
        return false;
    }
}

/**
 * Remove expired token
 */
function clearToken() {
    localStorage.removeItem('github_token');
    localStorage.removeItem('github_token_expiry');
    CONFIG.TOKEN = '';
    CONFIG.TOKEN_EXPIRY = null;
    console.log('Token cleared');
}

// ==================== AUTHENTICATION & SECURITY ====================

function isAdmin() {
    const currentUser = JSON.parse(sessionStorage.getItem('currentUser') || '{}');
    return currentUser.email === 'pakistanipride689@gmail.com';
}

function isManagerOrAdmin() {
    const currentUser = JSON.parse(sessionStorage.getItem('currentUser') || '{}');
    return currentUser.role === 'Manager' || currentUser.role === 'Admin';
}

// ==================== GITHUB API CORE FUNCTIONS ====================

async function githubAPI(endpoint, method = 'GET', body = null) {
    if (!CONFIG.TOKEN) {
        throw new Error('GitHub token not configured. Please set it in login page.');
    }

    const url = `https://api.github.com/repos/${CONFIG.OWNER}/${CONFIG.REPO}${endpoint}`;

    const options = {
        method: method,
        headers: {
            'Authorization': `token ${CONFIG.TOKEN}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json',
            'User-Agent': 'STPL-CMS'
        }
    };

    if (body) {
        options.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(url, options);

        if (response.status === 401) {
            clearToken();
            throw new Error('Token expired or invalid. Please generate a new token.');
        }
        if (response.status === 403) {
            throw new Error('API rate limit exceeded. Please wait 1 hour.');
        }
        if (response.status === 404) {
            throw new Error('Repository not found. Please check settings.');
        }

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`GitHub API Error: ${response.status}`);
        }

        if (method === 'DELETE') {
            return { success: true };
        }

        return await response.json();
    } catch (error) {
        console.error('GitHub API Error:', error);
        throw error;
    }
}

// ==================== DATA STORAGE FUNCTIONS ====================

async function saveToGitHub(dataType, data) {
    const label = CONFIG.LABELS[dataType.toUpperCase()];
    if (!label) {
        throw new Error(`Unknown data type: ${dataType}`);
    }

    const timestamp = new Date().toISOString();
    const uniqueId = data.id || data.empId || Date.now().toString();
    const title = `[${dataType.toUpperCase()}] ${uniqueId} - ${timestamp}`;

    const body = JSON.stringify({
        ...data,
        _storedAt: timestamp,
        _dataType: dataType,
        _uniqueId: uniqueId
    }, null, 2);

    const issue = await githubAPI('/issues', 'POST', {
        title: title,
        body: body,
        labels: [label, 'stpl-cms']
    });

    return {
        success: true,
        issueNumber: issue.number,
        url: issue.html_url
    };
}

async function getFromGitHub(dataType) {
    const label = CONFIG.LABELS[dataType.toUpperCase()];
    if (!label) {
        throw new Error(`Unknown data type: ${dataType}`);
    }

    const issues = await githubAPI(`/issues?labels=${label},stpl-cms&state=all&per_page=100`);

    const records = [];
    for (const issue of issues) {
        try {
            const data = JSON.parse(issue.body);
            records.push({
                ...data,
                _issueNumber: issue.number,
                _issueState: issue.state,
                _issueUrl: issue.html_url
            });
        } catch (e) {
            console.warn(`Could not parse issue #${issue.number}:`, e);
        }
    }

    return records;
}

async function updateOnGitHub(issueNumber, newData) {
    const body = JSON.stringify({
        ...newData,
        _updatedAt: new Date().toISOString()
    }, null, 2);

    return await githubAPI(`/issues/${issueNumber}`, 'PATCH', { body: body });
}

async function deleteFromGitHub(issueNumber) {
    if (!isAdmin()) {
        throw new Error('Only admin can delete records');
    }
    return await githubAPI(`/issues/${issueNumber}`, 'PATCH', { state: 'closed' });
}

async function clearAllData(dataType) {
    if (!isAdmin()) {
        alert('Only admin can clear all data!');
        return false;
    }

    const confirmMsg = `WARNING: Delete ALL ${dataType} records?\n\nThis cannot be undone.`;
    if (!confirm(confirmMsg)) return false;

    const doubleConfirm = prompt(`Type "DELETE ALL ${dataType.toUpperCase()}" to confirm:`);
    if (doubleConfirm !== `DELETE ALL ${dataType.toUpperCase()}`) {
        alert('Confirmation failed. Data not deleted.');
        return false;
    }

    try {
        const records = await getFromGitHub(dataType);
        let deleted = 0;
        for (const record of records) {
            if (record._issueNumber) {
                await deleteFromGitHub(record._issueNumber);
                deleted++;
            }
        }
        alert(`Successfully closed ${deleted} ${dataType} records.`);
        return true;
    } catch (error) {
        alert('Error clearing data: ' + error.message);
        return false;
    }
}

// ==================== SYNC FUNCTIONS ====================

async function syncLocalToGitHub(dataType, localStorageKey) {
    const localData = JSON.parse(localStorage.getItem(localStorageKey) || '[]');
    if (localData.length === 0) {
        console.log(`No local data found for ${dataType}`);
        return { success: 0, failed: 0 };
    }

    console.log(`Syncing ${localData.length} ${dataType} records to GitHub...`);
    let success = 0, failed = 0;

    for (const item of localData) {
        try {
            await saveToGitHub(dataType, item);
            success++;
        } catch (error) {
            console.error(`Failed to sync item:`, error);
            failed++;
        }
    }

    console.log(`Sync complete: ${success} success, ${failed} failed`);
    return { success, failed };
}

async function fullSyncToGitHub() {
    const results = {};
    results.complaints = await syncLocalToGitHub('complaints', 'complaints');
    results.inventory = await syncLocalToGitHub('inventory', 'inventoryRecords');
    results.hostel = await syncLocalToGitHub('hostel', 'hostelRecords');
    results.signupRequests = await syncLocalToGitHub('signup_requests', 'signupRequests');
    return results;
}

// ==================== OFFLINE SUPPORT ====================

const OfflineQueue = {
    KEY: 'stpl_offline_queue',

    add(dataType, data) {
        const queue = JSON.parse(localStorage.getItem(this.KEY) || '[]');
        queue.push({ dataType, data, timestamp: Date.now() });
        localStorage.setItem(this.KEY, JSON.stringify(queue));
    },

    getAll() {
        return JSON.parse(localStorage.getItem(this.KEY) || '[]');
    },

    clear() {
        localStorage.removeItem(this.KEY);
    },

    async process() {
        const queue = this.getAll();
        if (queue.length === 0) return;

        console.log(`Processing ${queue.length} offline items...`);
        let success = 0;

        for (const item of queue) {
            try {
                await saveToGitHub(item.dataType, item.data);
                success++;
            } catch (error) {
                console.error('Failed to process offline item:', error);
            }
        }

        this.clear();
        console.log(`Offline sync complete: ${success}/${queue.length} success`);
    }
};

async function smartSave(dataType, data) {
    try {
        const result = await saveToGitHub(dataType, data);
        return { success: true, source: 'github', ...result };
    } catch (error) {
        console.warn('GitHub save failed, queuing for offline sync:', error);
        OfflineQueue.add(dataType, data);

        const localKey = dataType === 'complaints' ? 'complaints' : 
                        dataType === 'inventory' ? 'inventoryRecords' :
                        dataType === 'hostel' ? 'hostelRecords' : 'signupRequests';

        const existing = JSON.parse(localStorage.getItem(localKey) || '[]');
        existing.push(data);
        localStorage.setItem(localKey, JSON.stringify(existing));

        return { 
            success: true, 
            source: 'offline', 
            message: 'Saved locally. Will sync to GitHub when online.' 
        };
    }
}

async function smartGet(dataType) {
    try {
        const githubData = await getFromGitHub(dataType);
        if (githubData.length > 0) {
            return { success: true, source: 'github', data: githubData };
        }
    } catch (error) {
        console.warn('GitHub fetch failed, using local data:', error);
    }

    const localKey = dataType === 'complaints' ? 'complaints' : 
                    dataType === 'inventory' ? 'inventoryRecords' :
                    dataType === 'hostel' ? 'hostelRecords' : 'signupRequests';

    const localData = JSON.parse(localStorage.getItem(localKey) || '[]');
    return { success: true, source: 'local', data: localData };
}

// ==================== NETWORK MONITORING ====================

window.addEventListener('online', () => {
    console.log('Back online! Syncing offline data...');
    OfflineQueue.process();
});

window.addEventListener('offline', () => {
    console.log('Offline mode. Data will be queued for sync.');
});

// ==================== EXPORT ====================

window.STPLBackend = {
    CONFIG,
    setGitHubToken,
    checkTokenStatus,
    showTokenStatus,
    testToken,
    clearToken,
    isAdmin,
    isManagerOrAdmin,
    saveToGitHub,
    getFromGitHub,
    updateOnGitHub,
    deleteFromGitHub,
    clearAllData,
    smartSave,
    smartGet,
    syncLocalToGitHub,
    fullSyncToGitHub,
    OfflineQueue
};

// Auto-check token status on load
if (CONFIG.TOKEN) {
    showTokenStatus();
}

console.log('STPL GitHub Backend v2 loaded');
console.log('Owner:', CONFIG.OWNER, '| Repo:', CONFIG.REPO);
