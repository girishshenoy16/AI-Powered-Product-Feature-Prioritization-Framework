let masterData = null;
let filteredFeatures = [];
let charts = {};
let matrixLimit = 50;
let sortCol = 'finalPriority';
let sortDir = 'desc';
let quickFilter = 'all';
let chartFilters = { kano: null, decision: null, sentiment: null, rice: null, segment: null };
// Pre-computed global rank map (rebuilt once per data load, not per card)
let globalRankMap = new Map();

// ── Color Palette (Light Minimalist) ──────────────────────────────────────────
const COLORS = {
    primary:      '#4f46e5',
    primaryLight: '#6366f1',
    success:      '#0891b2',
    warning:      '#d97706',
    danger:       '#dc2626',
    border:       '#e2e4e9',
    textMain:     '#111318',
    textMuted:    '#52556a',
    textFaint:    '#8c90a6',
    grid:         '#f0f0f2'
};
const KANO_COLORS     = { 'Basic': COLORS.danger, 'Performance': COLORS.primaryLight, 'Delighters': COLORS.success, 'Indifferent': COLORS.textFaint };
const MOSCOW_COLORS   = { 'Must Have': COLORS.success, 'Should Have': COLORS.warning, 'Could Have': COLORS.primaryLight, "Won't Have for Now": COLORS.textFaint };
// Note: PM Decision data only contains 'Approved' and 'Under Review'
const DECISION_COLORS = { 'Approved': COLORS.success, 'Under Review': COLORS.warning, 'Postponed': COLORS.primaryLight, 'Rejected': COLORS.danger };

// ── Tooltip defaults (light) ───────────────────────────────────────────────────
const TT = { backgroundColor: '#fff', borderColor: COLORS.border, borderWidth: 1, titleColor: COLORS.textMain, bodyColor: COLORS.textMuted };

const SORT_FIELDS = {
    'finalPriority': f => f["Final Priority Score"],
    'rice':          f => f["RICE Score"],
    'revenue':       f => f["Revenue Potential"],
    'demand':        f => f["Number of Customer Requests"],
    'effort':        f => f["Development Effort"],
    'impact':        f => f["Customer Impact Score"]
};

// ─────────────────────────────────────────────────────────────────────────────
function initDashboard() {
    if (masterData) return;

    // Fast-path: if window.DASHBOARD_DATA was pre-loaded via script tag and fetch might be restricted (e.g. file://)
    const isLocalFile = window.location.protocol === 'file:';

    const basePath = window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
    const candidateUrls = [
        'dashboard_data.json',
        './dashboard_data.json',
        basePath + 'dashboard_data.json',
        'docs/dashboard_data.json',
        './docs/dashboard_data.json',
        basePath + 'docs/dashboard_data.json'
    ];

    function tryFetch(index) {
        if (index >= candidateUrls.length || isLocalFile) {
            // Check for window.DASHBOARD_DATA fallback
            if (typeof window.DASHBOARD_DATA !== 'undefined' && window.DASHBOARD_DATA && window.DASHBOARD_DATA.features) {
                masterData = window.DASHBOARD_DATA;
                filteredFeatures = [...masterData.features];
                boot();
                return;
            }
            showDataError();
            return;
        }

        const url = candidateUrls[index];
        fetch(url)
            .then(r => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            })
            .then(d => {
                if (!d || !d.features) throw new Error('Invalid JSON format');
                masterData = d;
                filteredFeatures = [...masterData.features];
                boot();
            })
            .catch(() => {
                tryFetch(index + 1);
            });
    }

    function showDataError() {
        // Final fallback check
        if (typeof window.DASHBOARD_DATA !== 'undefined' && window.DASHBOARD_DATA && window.DASHBOARD_DATA.features) {
            masterData = window.DASHBOARD_DATA;
            filteredFeatures = [...masterData.features];
            boot();
            return;
        }
        const ws = document.querySelector('main.workspace');
        if (ws) {
            ws.innerHTML = `
                <div style="padding:40px;text-align:center;color:var(--danger)">
                    <h2>Data Connection Error</h2>
                    <p style="margin-top:10px;color:var(--text-muted)">
                        Could not load <code>dashboard_data.json</code>.<br>
                        If viewing locally via <code>file://</code>, please run a local web server (e.g. <code>python -m http.server 8000 --directory docs</code> or <code>npx serve docs</code>).<br>
                        On GitHub Pages, ensure repository settings under <strong>Settings &rarr; Pages</strong> are set to <strong>Branch: main / folder: /docs</strong>.
                    </p>
                </div>`;
        }
    }

    tryFetch(0);
}



function boot() {
    // Build global rank map once (Priority Score descending)
    [...masterData.features]
        .sort((a, b) => b["Final Priority Score"] - a["Final Priority Score"])
        .forEach((f, i) => globalRankMap.set(f["Feature ID"], i + 1));
    initializeSlicers();
    initializeCharts();
    setupEventListeners();
    updateDashboard();
}

// ─── SLICERS ──────────────────────────────────────────────────────────────────
function initializeSlicers() {
    const opts = masterData.filterOptions;
    populateSelect('slicer-segment',  opts.customerSegments);
    populateSelect('slicer-category', opts.kanoCategories);
    populateSelect('slicer-source',   opts.requestSources);
    populateSelect('slicer-quarter',  opts.roadmapQuarters);
    populateSelect('slicer-status',   opts.featureStatuses);

    const maxRice = Math.max(...masterData.features.map(f => f["RICE Score"]));
    const slider  = document.getElementById('slicer-rice-min');
    slider.max    = Math.ceil(maxRice / 1000) * 1000;
    slider.value  = 0;
}

function populateSelect(id, items) {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="ALL">All</option>';
    [...items].sort().forEach(item => {
        const o = document.createElement('option');
        o.value = item; o.textContent = item;
        sel.appendChild(o);
    });
}

// ─── FILTERING ────────────────────────────────────────────────────────────────
function applyFiltering() {
    const seg   = document.getElementById('slicer-segment').value;
    const cat   = document.getElementById('slicer-category').value;
    const src   = document.getElementById('slicer-source').value;
    const qtr   = document.getElementById('slicer-quarter').value;
    const stat  = document.getElementById('slicer-status').value;
    const srch  = document.getElementById('slicer-search').value.toLowerCase();
    const minR  = parseInt(document.getElementById('slicer-rice-min').value) || 0;
    const HIGH  = masterData.kpis.highPriorityThreshold || 72.0;

    filteredFeatures = masterData.features.filter(f => {
        if (seg   !== 'ALL' && f["Customer Segment"]     !== seg)  return false;
        if (cat   !== 'ALL' && f["Kano Category"]         !== cat)  return false;
        if (src   !== 'ALL' && f["Request Source"]        !== src)  return false;
        if (qtr   !== 'ALL' && f["Roadmap Quarter"]       !== qtr)  return false;
        if (stat  !== 'ALL' && f["Feature Status"]        !== stat) return false;
        if (f["RICE Score"] < minR) return false;
        if (srch && !f["Feature Name"].toLowerCase().includes(srch) && !f["Feature ID"].toLowerCase().includes(srch)) return false;

        // Chart cross-filters
        if (chartFilters.segment   && f["Customer Segment"]          !== chartFilters.segment)  return false;
        if (chartFilters.kano      && f["Kano Category"]             !== chartFilters.kano)     return false;
        if (chartFilters.decision  && f["Product Manager Decision"]  !== chartFilters.decision) return false;
        if (chartFilters.sentiment) {
            const s = f["AI Sentiment Score"];
            if (chartFilters.sentiment === 'Negative' && s > -0.2)  return false;
            if (chartFilters.sentiment === 'Positive' && s < 0.2)   return false;
            if (chartFilters.sentiment === 'Neutral'  && (s <= -0.2 || s >= 0.2)) return false;
        }
        if (chartFilters.rice) {
            const r = f["RICE Score"];
            if (chartFilters.rice === '0-1K'    && !(r < 1000))             return false;
            if (chartFilters.rice === '1K-5K'   && !(r >= 1000 && r < 5000))  return false;
            if (chartFilters.rice === '5K-10K'  && !(r >= 5000 && r < 10000)) return false;
            if (chartFilters.rice === '10K-50K' && !(r >= 10000 && r < 50000)) return false;
            if (chartFilters.rice === '50K+'    && !(r >= 50000))           return false;
        }

        // Quick filters
        if (quickFilter === 'high-priority' && f["Final Priority Score"] < HIGH) return false;
        if (quickFilter === 'build-now'     && f["Roadmap Quarter"]       !== 'Q1') return false;
        if (quickFilter === 'high-revenue'  && f["Revenue Potential"]     < 50000) return false;
        if (quickFilter === 'neg-sentiment' && f["AI Sentiment Score"]    > -0.2)  return false;
        if (quickFilter === 'low-effort'    && f["Development Effort"]    > 3)     return false;

        return true;
    });

    document.getElementById('rowcount').textContent = filteredFeatures.length.toLocaleString();
    updateFilterCountBadge();
    updateChartFilterBadge();
}

function updateFilterCountBadge() {
    const el = document.getElementById('sidebar-count');
    if (el) el.textContent = `Showing ${filteredFeatures.length.toLocaleString()} of ${masterData.features.length.toLocaleString()} features`;

    const badge = document.getElementById('active-filter-badge');
    if (badge) {
        let activeCount = 0;
        if (document.getElementById('slicer-segment')?.value !== 'ALL') activeCount++;
        if (document.getElementById('slicer-category')?.value !== 'ALL') activeCount++;
        if (document.getElementById('slicer-source')?.value !== 'ALL') activeCount++;
        if (document.getElementById('slicer-quarter')?.value !== 'ALL') activeCount++;
        if (document.getElementById('slicer-status')?.value !== 'ALL') activeCount++;
        if (parseInt(document.getElementById('slicer-rice-min')?.value || 0) > 0) activeCount++;
        if (document.getElementById('slicer-search')?.value.trim() !== '') activeCount++;
        if (quickFilter !== 'all') activeCount++;
        if (Object.values(chartFilters).some(v => v)) activeCount++;

        if (activeCount > 0) {
            badge.style.display = 'inline-block';
            badge.textContent = `${activeCount} Active`;
        } else {
            badge.style.display = 'none';
        }
    }
}

function updateChartFilterBadge() {
    const badge = document.getElementById('chart-filter-badge');
    if (!badge) return;
    const active = Object.entries(chartFilters).filter(([, v]) => v);
    if (active.length === 0) { badge.classList.add('hidden'); return; }
    badge.classList.remove('hidden');
    const txt = document.getElementById('chart-filter-text');
    if (txt) txt.textContent = active.map(([k, v]) => `${k}: ${v}`).join(' · ');
}

function toggleChartFilter(type, value) {
    if (chartFilters[type] === value) chartFilters[type] = null;
    else chartFilters[type] = value;
    updateDashboard();
}

function clearChartFilters() {
    chartFilters = { kano: null, decision: null, sentiment: null, rice: null, segment: null };
    updateDashboard();
}

// ─── MAIN UPDATE LOOP ─────────────────────────────────────────────────────────
function updateDashboard() {
    applyFiltering();
    renderKPIs();
    renderPipelineStory();
    renderExecutiveBrief();
    renderCharts();
    renderTable();
    renderRoadmap();
}

// ─── KPIs ─────────────────────────────────────────────────────────────────────
function renderKPIs() {
    const HIGH       = masterData.kpis.highPriorityThreshold || 72.0;
    const total      = filteredFeatures.length;
    const highPrio   = filteredFeatures.filter(f => f["Final Priority Score"] >= HIGH).length;
    // 'Later' is the data value for not-roadmapped; Q1/Q2/Q3 are roadmapped
    const roadmapped = filteredFeatures.filter(f => ['Q1','Q2','Q3'].includes(f["Roadmap Quarter"])).length;
    const gap        = Math.max(0, highPrio - roadmapped);
    const revOpp     = filteredFeatures
        .filter(f => f["Product Manager Decision"] === "Approved")
        .reduce((a, f) => a + f["Revenue Potential"], 0);

    const q1Count = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q1').length;
    const q2Count = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q2').length;
    const q3Count = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q3').length;

    setText('kpi-total-requests',     total.toLocaleString());
    setText('kpi-total-sub',          `${highPrio.toLocaleString()} high-priority (Score ≥ ${HIGH.toFixed(0)})`);
    setText('kpi-high-priority',      highPrio.toLocaleString());
    setText('kpi-high-priority-sub',  `${total > 0 ? ((highPrio/total)*100).toFixed(1) : 0}% of view backlog`);
    setText('kpi-roadmap-capacity',   roadmapped.toLocaleString());
    setText('kpi-roadmap-cap-sub',    `${q1Count} NOW · ${q2Count} NEXT · ${q3Count} LATER`);
    setText('kpi-capacity-gap',       gap.toLocaleString());
    setText('kpi-capacity-gap-sub',    `${highPrio.toLocaleString()} high-priority − ${roadmapped.toLocaleString()} roadmapped = ${gap.toLocaleString()} deferred`);
    setText('kpi-revenue-opportunity','~$' + (revOpp / 1_000_000).toFixed(1) + 'M');
    setText('kpi-revenue-sub',        `${filteredFeatures.filter(f => f["Product Manager Decision"] === 'Approved').length.toLocaleString()} approved features · estimated opportunity`);
}

// ─── PIPELINE STORY ───────────────────────────────────────────────────────────
function renderPipelineStory() {
    const HIGH     = masterData.kpis.highPriorityThreshold || 72.0;
    const total    = filteredFeatures.length;
    const highP    = filteredFeatures.filter(f => f["Final Priority Score"] >= HIGH).length;
    const q1       = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q1').length;
    const q2       = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q2').length;
    // Data uses 'Q3' for LATER and 'Later' for not-roadmapped
    const q3       = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q3').length;
    const roadmap  = q1 + q2 + q3;
    const gap      = Math.max(0, highP - roadmap);

    setText('ps-total',         total.toLocaleString());
    setText('ps-high-priority', highP.toLocaleString());
    setText('ps-roadmapped',    roadmap.toLocaleString());
    setText('ps-q1',            q1.toLocaleString());
    setText('ps-q2',            q2.toLocaleString());
    setText('ps-q3',            q3.toLocaleString());
    setText('ps-gap',           gap.toLocaleString());
}

// ─── EXECUTIVE BRIEF ──────────────────────────────────────────────────────────
function renderExecutiveBrief() {
    const HIGH       = masterData.kpis.highPriorityThreshold || 72.0;
    const total      = filteredFeatures.length;
    const highP      = filteredFeatures.filter(f => f["Final Priority Score"] >= HIGH).length;
    const q1         = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q1').length;
    const q2         = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q2').length;
    // Data uses 'Q3' for LATER horizon (not 'Q4' — confirmed from data audit)
    const q3         = filteredFeatures.filter(f => f["Roadmap Quarter"] === 'Q3').length;
    const roadmapped = q1 + q2 + q3;
    const gap        = Math.max(0, highP - roadmapped);
    // Only 'Approved' and 'Under Review' exist in the data
    const review     = filteredFeatures.filter(f => f["Product Manager Decision"] === 'Under Review').length;
    const negHighP   = filteredFeatures.filter(f => f["Final Priority Score"] >= HIGH && f["AI Sentiment Score"] <= -0.2);
    const negRevExp  = negHighP.reduce((a, f) => a + f["Revenue Potential"], 0);

    // Dynamic, concise executive brief from live filtered data (~5 second read)
    let brief = total === 0
        ? 'No features match the current filter selection. Reset filters to restore the full backlog view.'
        : `${highP.toLocaleString()} of ${total.toLocaleString()} features qualify as high priority. Current roadmap capacity supports ${roadmapped.toLocaleString()}, leaving ${gap.toLocaleString()} high-priority opportunities capacity-constrained. The roadmap prioritizes the highest-value opportunities using customer demand, sentiment, RICE, Kano, revenue, impact, and effort.`;

    setText('brief-text',   brief);
    setText('brief-now',    q1.toLocaleString());
    setText('brief-review', review.toLocaleString());
    setText('brief-defer',  gap.toLocaleString());
}

// ─── CHARTS ───────────────────────────────────────────────────────────────────
function initializeCharts() {
    const baseGrid = (xTitle, yTitle) => ({
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: TT },
        scales: {
            x: { grid: { color: COLORS.grid }, ticks: { color: COLORS.textMuted, font: { size: 11 } }, title: xTitle ? { display: true, text: xTitle, color: COLORS.textFaint, font: { size: 11 } } : undefined },
            y: { grid: { color: COLORS.grid }, ticks: { color: COLORS.textMuted, font: { size: 11 } }, title: yTitle ? { display: true, text: yTitle, color: COLORS.textFaint, font: { size: 11 } } : undefined }
        }
    });

    // 1. RICE histogram
    charts.rice = new Chart(document.getElementById('chartRice'), {
        type: 'bar',
        data: { labels: [], datasets: [{ data: [], backgroundColor: COLORS.primaryLight, borderRadius: 4 }] },
        options: {
            ...baseGrid('RICE Efficiency Range', 'Features'),
            onClick: (evt, els) => { if (els.length) { const lbl = charts.rice.data.labels[els[0].index]; toggleChartFilter('rice', lbl); } }
        }
    });

    // 2. Kano donut
    charts.kano = new Chart(document.getElementById('chartKano'), {
        type: 'doughnut',
        data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderWidth: 0 }] },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '65%',
            plugins: {
                legend: { position: 'bottom', labels: { color: COLORS.textMuted, font: { size: 11 }, padding: 12 } },
                tooltip: TT
            },
            onClick: (evt, els) => { if (els.length) { const lbl = charts.kano.data.labels[els[0].index]; toggleChartFilter('kano', lbl); } }
        }
    });

    // 3. PM Decision funnel
    charts.funnel = new Chart(document.getElementById('chartFunnel'), {
        type: 'bar',
        data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderRadius: 5 }] },
        options: {
            indexAxis: 'y', responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: TT },
            scales: {
                x: { grid: { color: COLORS.grid }, ticks: { color: COLORS.textMuted, font: { size: 11 } } },
                y: { grid: { display: false }, ticks: { color: COLORS.textMuted, font: { size: 11 } } }
            },
            onClick: (evt, els) => { if (els.length) { const lbl = charts.funnel.data.labels[els[0].index]; toggleChartFilter('decision', lbl); } }
        }
    });

    // 4. Backlog Allocation by Roadmap Horizon (Stacked Bar)
    charts.moscow = new Chart(document.getElementById('chartMoscowQ'), {
        type: 'bar',
        data: { labels: ['NOW (Q1)', 'NEXT (Q2)', 'LATER (Q3)', 'NOT ROADMAPPED'], datasets: [] },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: true, position: 'bottom', labels: { color: COLORS.textMuted, font: { size: 11 }, padding: 14 } },
                tooltip: TT
            },
            scales: {
                x: { stacked: true, grid: { display: false }, ticks: { color: COLORS.textMuted, font: { size: 11 } } },
                y: { stacked: true, grid: { color: COLORS.grid }, ticks: { color: COLORS.textMuted, font: { size: 11 } } }
            }
        }
    });

    // 5. High-Priority Opportunity by Customer Segment (horizontal bar)
    charts.segment = new Chart(document.getElementById('chartSegment'), {
        type: 'bar',
        data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderRadius: 4 }] },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    ...TT,
                    callbacks: {
                        label: ctx => {
                            const rev = ctx.raw || 0;
                            const hp = ctx.dataset._hpCounts?.[ctx.dataIndex] || 0;
                            const tot = ctx.dataset._totalCounts?.[ctx.dataIndex] || 0;
                            return [
                                `Est. Revenue Opportunity: ~$${(rev / 1_000_000).toFixed(1)}M`,
                                `High-Priority Features: ${hp} of ${tot} (${tot > 0 ? ((hp/tot)*100).toFixed(0) : 0}%)`
                            ];
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: COLORS.grid },
                    ticks: {
                        color: COLORS.textMuted,
                        font: { size: 10 },
                        callback: val => `$${(val / 1_000_000).toFixed(0)}M`
                    },
                    title: { display: true, text: 'High-Priority Est. Opportunity ($M)', color: COLORS.textFaint, font: { size: 10.5 } }
                },
                y: {
                    grid: { display: false },
                    ticks: { color: COLORS.textMuted, font: { size: 11, weight: '600' } }
                }
            },
            onClick: (evt, els) => {
                if (els.length) {
                    const seg = charts.segment.data.labels[els[0].index];
                    toggleChartFilter('segment', seg);
                }
            }
        }
    });

    // 6. Sentiment
    charts.sentiment = new Chart(document.getElementById('chartSentiment'), {
        type: 'bar',
        data: { labels: ['Negative\n(≤-0.2)', 'Neutral\n(-0.2–0.2)', 'Positive\n(≥0.2)'], datasets: [{ data: [0,0,0], backgroundColor: [COLORS.danger, COLORS.textFaint, COLORS.success], borderRadius: 4 }] },
        options: {
            ...baseGrid('Sentiment Band', 'Feature Count'),
            plugins: {
                legend: { display: false },
                tooltip: {
                    ...TT,
                    callbacks: {
                        afterLabel: ctx => {
                            if (ctx.dataIndex === 0) {
                                const HIGH = masterData.kpis.highPriorityThreshold || 72.0;
                                const n = filteredFeatures.filter(f => f["AI Sentiment Score"] <= -0.2 && f["Final Priority Score"] >= HIGH).length;
                                return n > 0 ? `⚠ ${n} of these are high-priority pain signals` : null;
                            }
                        }
                    }
                }
            },
            onClick: (evt, els) => {
                if (els.length) {
                    const labels = ['Negative','Neutral','Positive'];
                    toggleChartFilter('sentiment', labels[els[0].index]);
                }
            }
        }
    });

    // 7. Impact vs Effort scatter — with quadrant labels plugin
    const quadrantPlugin = {
        id: 'quadrantLabels',
        afterDraw(chart) {
            if (!chart.chartArea) return;
            const { ctx, chartArea: { left, right, top, bottom } } = chart;
            const midX = (left + right) / 2;
            const midY = (top + bottom) / 2;
            ctx.save();
            ctx.font = 'bold 10px Inter, sans-serif';
            ctx.fillStyle = 'rgba(140,144,166,0.55)';
            ctx.textAlign = 'left';  ctx.fillText('⚡ QUICK WINS',    left + 10, top + 18);
            ctx.textAlign = 'right'; ctx.fillText('🎯 STRATEGIC BETS', right - 10, top + 18);
            ctx.textAlign = 'left';  ctx.fillText('FILL-INS',          left + 10, bottom - 10);
            ctx.textAlign = 'right'; ctx.fillText('AVOID / DEFER',     right - 10, bottom - 10);
            // Draw quadrant dividers
            ctx.strokeStyle = 'rgba(226,228,233,0.7)';
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(midX, top); ctx.lineTo(midX, bottom); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(left, midY); ctx.lineTo(right, midY); ctx.stroke();
            ctx.restore();
        }
    };

    charts.matrix = new Chart(document.getElementById('chartMatrix'), {
        type: 'scatter',
        data: { datasets: [] },
        plugins: [quadrantPlugin],
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { display: true, position: 'bottom', labels: { color: COLORS.textMuted, font: { size: 11 }, padding: 14 } },
                tooltip: {
                    ...TT,
                    callbacks: { label: ctx => `${ctx.raw.name} | Effort: ${ctx.raw.x} PM | Impact: ${ctx.raw.y}/10 | Priority: ${ctx.raw.priority.toFixed(1)} | RICE: ${ctx.raw.rice.toLocaleString()}` }
                }
            },
            scales: {
                x: { grid: { color: COLORS.grid }, ticks: { color: COLORS.textMuted }, title: { display: true, text: 'Development Effort (Person-Months)', color: COLORS.textMuted } },
                y: { grid: { color: COLORS.grid }, ticks: { color: COLORS.textMuted }, title: { display: true, text: 'Customer Impact (1–10)', color: COLORS.textMuted } }
            },
            onClick: (evt, els) => {
                if (els.length) {
                    const pt = charts.matrix.data.datasets[els[0].datasetIndex].data[els[0].index];
                    if (pt?.id) openDetailDrawer(pt.id);
                }
            }
        }
    });
}

function renderCharts() {
    if (!filteredFeatures.length) {
        renderEmptyCharts();
        return;
    }

    const HIGH = masterData?.kpis?.highPriorityThreshold || 72.0;

    // 1. RICE bins
    const bins   = ['0-1K','1K-5K','5K-10K','10K-50K','50K+'];
    const counts = [0,0,0,0,0];
    filteredFeatures.forEach(f => {
        const s = f["RICE Score"];
        if (s < 1000) counts[0]++; else if (s < 5000) counts[1]++;
        else if (s < 10000) counts[2]++; else if (s < 50000) counts[3]++;
        else counts[4]++;
    });
    charts.rice.data.labels = bins;
    charts.rice.data.datasets[0].data = counts;
    charts.rice.update();

    // 2. Kano mix
    const kanoOrder = ['Basic','Performance','Delighters','Indifferent'];
    const kanoCounts = {}; kanoOrder.forEach(k => kanoCounts[k] = 0);
    filteredFeatures.forEach(f => { if (kanoCounts[f["Kano Category"]] !== undefined) kanoCounts[f["Kano Category"]]++; });
    const total = filteredFeatures.length;
    charts.kano.data.labels = kanoOrder;
    charts.kano.data.datasets[0].data = kanoOrder.map(k => kanoCounts[k]);
    charts.kano.data.datasets[0].backgroundColor = kanoOrder.map(k => KANO_COLORS[k]);
    charts.kano.update();

    // Defensible Kano insight with actual calculated %
    const basicCount = kanoCounts['Basic'] || 0;
    const basicPct   = total > 0 ? ((basicCount / total) * 100).toFixed(0) : 0;
    setText('kano-insight', `${basicPct}% of the filtered backlog is categorized as Basic, reflecting core table-stakes functionality.`);

    // 3. PM decisions — derive categories dynamically from actual data (only 'Approved' + 'Under Review' exist)
    const decCounts = {};
    filteredFeatures.forEach(f => {
        const d = f["Product Manager Decision"];
        decCounts[d] = (decCounts[d] || 0) + 1;
    });
    // Sort by count descending so the largest bar is on top
    const decOrder = Object.keys(decCounts).sort((a, b) => decCounts[b] - decCounts[a]);
    charts.funnel.data.labels = decOrder;
    charts.funnel.data.datasets[0].data = decOrder.map(d => decCounts[d]);
    charts.funnel.data.datasets[0].backgroundColor = decOrder.map(d => DECISION_COLORS[d] || COLORS.textFaint);
    charts.funnel.update();

    // 4. Backlog Allocation by Roadmap Horizon
    // Data values: Q1=NOW, Q2=NEXT, Q3=LATER, 'Later'=NOT ROADMAPPED (confirmed from data audit)
    const horizons   = ['NOW (Q1)', 'NEXT (Q2)', 'LATER (Q3)', 'NOT ROADMAPPED'];
    const moscowCats = ['Must Have', 'Should Have', 'Could Have', "Won't Have for Now"];
    const horizonData = {}; moscowCats.forEach(c => horizonData[c] = [0, 0, 0, 0]);

    filteredFeatures.forEach(f => {
        const q = f["Roadmap Quarter"];
        let hIdx = 3; // default: NOT ROADMAPPED (value is 'Later' in data)
        if (q === 'Q1') hIdx = 0;
        else if (q === 'Q2') hIdx = 1;
        else if (q === 'Q3') hIdx = 2;
        // 'Later' and any other value falls to index 3 (NOT ROADMAPPED)

        const mos = f["MoSCoW Category"];
        if (horizonData[mos]) horizonData[mos][hIdx]++;
    });

    charts.moscow.data.labels   = horizons;
    charts.moscow.data.datasets = moscowCats.map(c => ({ label: c, data: horizonData[c], backgroundColor: MOSCOW_COLORS[c] }));
    charts.moscow.update();

    // 5. High-Priority Opportunity by Customer Segment (dynamically calculated)
    const segMap = {};
    filteredFeatures.forEach(f => {
        const s = f["Customer Segment"];
        if (!segMap[s]) segMap[s] = { total: 0, hpCount: 0, hpRev: 0 };
        segMap[s].total++;
        if (f["Final Priority Score"] >= HIGH) {
            segMap[s].hpCount++;
            segMap[s].hpRev += f["Revenue Potential"];
        }
    });

    const segNames = Object.keys(segMap).sort((a, b) => segMap[b].hpRev - segMap[a].hpRev);
    const segPalette = {
        'Enterprise':  COLORS.primary,
        'Mid-Market':  COLORS.primaryLight,
        'SMB':         COLORS.success,
        'Power Users': COLORS.warning,
        'Free-Tier':   COLORS.textFaint
    };

    charts.segment.data.labels = segNames;
    charts.segment.data.datasets[0].data = segNames.map(s => segMap[s].hpRev);
    charts.segment.data.datasets[0]._hpCounts = segNames.map(s => segMap[s].hpCount);
    charts.segment.data.datasets[0]._totalCounts = segNames.map(s => segMap[s].total);
    charts.segment.data.datasets[0].backgroundColor = segNames.map(s => segPalette[s] || COLORS.primaryLight);
    charts.segment.update();

    // Sentiment insight — real-time calculation
    const negHighP = filteredFeatures.filter(f => f["AI Sentiment Score"] <= -0.2 && f["Final Priority Score"] >= HIGH);
    const negRevExposed = negHighP.reduce((a, f) => a + f["Revenue Potential"], 0);
    let sentInsight = negHighP.length > 0
        ? `⚠ ${negHighP.length.toLocaleString()} high-priority feature${negHighP.length > 1 ? 's have' : ' has'} negative customer sentiment, representing ~$${(negRevExposed/1_000_000).toFixed(1)}M in estimated opportunity exposure.`
        : 'No high-priority features with negative sentiment in current view.';
    setText('sentiment-insight', sentInsight);

    // 6. Sentiment distribution
    const sentCounts = [0,0,0];
    filteredFeatures.forEach(f => {
        const s = f["AI Sentiment Score"];
        if (s <= -0.2) sentCounts[0]++; else if (s >= 0.2) sentCounts[2]++; else sentCounts[1]++;
    });
    charts.sentiment.data.datasets[0].data = sentCounts;
    charts.sentiment.update();

    // 7. Impact vs Effort matrix
    const matrixSrc = [...filteredFeatures].sort((a,b) => b["Final Priority Score"] - a["Final Priority Score"]).slice(0, matrixLimit);
    const matrixData = {}; moscowCats.forEach(c => matrixData[c] = []);
    matrixSrc.forEach(f => {
        const cat = f["MoSCoW Category"];
        if (matrixData[cat]) matrixData[cat].push({
            x: f["Development Effort"],
            y: f["Customer Impact Score"],
            name: f["Feature Name"],
            id: f["Feature ID"],
            rice: Math.round(f["RICE Score"]),
            priority: f["Final Priority Score"]
        });
    });
    charts.matrix.data.datasets = moscowCats.map(c => ({ label: c, data: matrixData[c], backgroundColor: MOSCOW_COLORS[c], pointRadius: matrixLimit <= 50 ? 7 : 5 }));
    charts.matrix.update();
    const lbl = document.getElementById('matrix-limit-label');
    if (lbl) lbl.textContent = matrixLimit >= filteredFeatures.length ? 'Showing All' : `Showing Top ${matrixLimit}`;
}

function renderEmptyCharts() {
    [charts.rice, charts.kano, charts.funnel, charts.moscow, charts.segment, charts.sentiment].forEach(ch => {
        if (!ch) return;
        ch.data.labels = []; ch.data.datasets.forEach(d => d.data = []); ch.update();
    });
    if (charts.matrix) { charts.matrix.data.datasets = []; charts.matrix.update(); }
    setText('kano-insight', '');
    setText('sentiment-insight', '');
}

// ─── TABLE ────────────────────────────────────────────────────────────────────


function renderTable() {
    const tbody = document.getElementById('table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (filteredFeatures.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="empty-state"><div class="empty-icon">🔍</div><div>No features match the current filters.</div><button class="reset-btn" style="margin-top:12px;padding:6px 16px;width:auto;" onclick="resetAllFilters()">Clear Filters</button></td></tr>`;
        return;
    }

    const sorted = [...filteredFeatures].sort((a, b) => {
        const fn = SORT_FIELDS[sortCol] || SORT_FIELDS.finalPriority;
        const diff = fn(b) - fn(a);
        return sortDir === 'asc' ? -diff : diff;
    });
    const tableFeatures = sorted.slice(0, 20);

    tableFeatures.forEach(f => {
        const tr = document.createElement('tr');
        tr.dataset.id = f["Feature ID"];
        const decColor = DECISION_COLORS[f["Product Manager Decision"]] || COLORS.textFaint;
        const rank = globalRankMap.get(f["Feature ID"]) || '—';
        const isHP = f["Final Priority Score"] >= (masterData.kpis.highPriorityThreshold || 72.0);
        tr.innerHTML = `
            <td style="font-family:var(--font-mono);color:var(--text-faint);font-size:11px;text-align:center">#${rank}</td>
            <td style="text-align:left" title="${escHtml(f["Feature Name"])}">${truncateText(f["Feature Name"], 36)}${isHP ? ' <span style="color:var(--warning);font-size:9px">★HP</span>' : ''}</td>
            <td style="font-family:var(--font-mono);text-align:right;font-weight:700;color:var(--primary)">${f["Final Priority Score"].toFixed(1)}</td>
            <td style="font-family:var(--font-mono);text-align:right">${Math.round(f["RICE Score"]).toLocaleString()}</td>
            <td style="font-family:var(--font-mono);text-align:right;color:var(--success);font-weight:600">~$${Math.round(f["Revenue Potential"]/1000)}K</td>
            <td style="font-family:var(--font-mono);text-align:right">${f["Number of Customer Requests"].toLocaleString()}</td>
            <td style="text-align:center">${f["Kano Category"]}</td>
            <td style="text-align:center"><span class="badge ${getMoscowBadgeClass(f["MoSCoW Category"])}">${f["MoSCoW Category"].replace(' for Now','')}</span></td>
            <td style="text-align:center;font-size:11px;color:${decColor};font-weight:600">${f["Product Manager Decision"]}</td>
            <td style="font-family:var(--font-mono);text-align:center">${f["Roadmap Quarter"] === 'Later' ? 'Not Roadmapped' : f["Roadmap Quarter"]}</td>
        `;
        tr.addEventListener('click', () => openDetailDrawer(f["Feature ID"]));
        tbody.appendChild(tr);
    });

    // Update sort indicators
    document.querySelectorAll('th.sortable').forEach(th => {
        th.classList.remove('sort-asc','sort-desc');
        if (th.dataset.col === sortCol) th.classList.add(sortDir === 'asc' ? 'sort-asc' : 'sort-desc');
    });
}

// ─── ROADMAP BOARD ────────────────────────────────────────────────────────────
function renderRoadmap() {
    ['now','next','later'].forEach(id => {
        const col = document.getElementById(`roadmap-${id}`);
        if (!col) return;
        col.querySelectorAll('.roadmap-card').forEach(c => c.remove());
    });

    // Data uses 'Q3' for LATER — 'Q4' and 'Later' are NOT in roadmap
    const cols = { Q1: 'now', Q2: 'next', Q3: 'later' };
    const counts = { now: 0, next: 0, later: 0 };
    const revs   = { now: 0, next: 0, later: 0 };

    const sorted = [...filteredFeatures].sort((a,b) => b["Final Priority Score"] - a["Final Priority Score"]);
    sorted.forEach(f => {
        const colKey = cols[f["Roadmap Quarter"]];
        if (!colKey) return;  // 'Later' and any non-Q1/Q2/Q3 → skip (not roadmapped)
        counts[colKey]++;
        revs[colKey] += f["Revenue Potential"];
        document.getElementById(`roadmap-${colKey}`)?.appendChild(createRoadmapCard(f));
    });

    ['now','next','later'].forEach(id => {
        const ct = document.getElementById(`roadmap-${id}-count`);
        const rv = document.getElementById(`roadmap-${id}-rev`);
        if (ct) ct.textContent = counts[id];
        if (rv) rv.textContent = counts[id] > 0 ? `~$${(revs[id]/1_000_000).toFixed(1)}M est.` : '';
    });
}

function createRoadmapCard(f) {
    const card = document.createElement('div');
    card.className = 'roadmap-card';
    card.dataset.id = f["Feature ID"];
    const decColor = DECISION_COLORS[f["Product Manager Decision"]] || COLORS.textFaint;
    const HIGH = masterData.kpis.highPriorityThreshold || 72.0;
    const isHP = f["Final Priority Score"] >= HIGH;
    // Use pre-computed global rank map (built once in boot())
    const rank = globalRankMap.get(f["Feature ID"]) || '—';

    card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px">
            <div class="roadmap-card-title">${truncateText(f["Feature Name"], 32)}</div>
            <span style="font-family:var(--font-mono);font-size:10px;font-weight:700;color:var(--primary);flex-shrink:0">Score ${f["Final Priority Score"].toFixed(1)}</span>
        </div>
        <div class="roadmap-card-meta" style="margin-top:3px">
            <span>#${rank} · <span class="badge ${getMoscowBadgeClass(f["MoSCoW Category"])}" style="font-size:8px;padding:1px 5px">${f["MoSCoW Category"].replace(' for Now','')}</span> · ${f["Kano Category"]}</span>
            <span style="font-family:var(--font-mono);font-size:9.5px">RICE ${Math.round(f["RICE Score"]).toLocaleString()}</span>
        </div>
        <div class="roadmap-card-meta" style="margin-top:2px">
            <span style="font-size:10px;color:${decColor};font-weight:600">${f["Product Manager Decision"]}</span>
            <span style="font-size:9.5px;color:var(--success);font-weight:600">~$${Math.round(f["Revenue Potential"]/1000)}K est.${isHP ? ' ★HP' : ''}</span>
        </div>
    `;
    card.addEventListener('click', () => openDetailDrawer(f["Feature ID"]));
    return card;
}

// ─── DETAIL DRAWER (SINGLE SOURCE OF TRUTH) ───────────────────────────────────
function openDetailDrawer(id) {
    const f = masterData.features.find(x => x["Feature ID"] === id);
    if (!f) return;

    setText('drawer-feat-id',  f["Feature ID"]);
    setText('drawer-title',    f["Feature Name"]);
    setText('drawer-desc',     f["Feature Description"]);
    setText('drawer-source',   f["Request Source"]);
    setText('drawer-segment',  f["Customer Segment"]);

    const mEl = document.getElementById('drawer-moscow');
    if (mEl) { mEl.className = `badge ${getMoscowBadgeClass(f["MoSCoW Category"])}`; mEl.textContent = f["MoSCoW Category"]; }
    setText('drawer-kano',        f["Kano Category"]);
    setText('drawer-pm-decision', f["Product Manager Decision"]);

    // Full RICE breakdown
    const riceEl = document.getElementById('drawer-rice');
    if (riceEl) {
        const conf = (f["Confidence Score"] * 100).toFixed(0);
        riceEl.innerHTML = `
            <div style="font-size:22px;font-weight:800;color:var(--primary);margin-bottom:6px">${Math.round(f["RICE Score"]).toLocaleString()}</div>
            <div style="font-size:11px;color:var(--text-muted);line-height:1.8">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 16px">
                    <span>Reach</span><b>${f["Reach Score"].toLocaleString()} users</b>
                    <span>Impact</span><b>${f["Impact Score"]} / 10</b>
                    <span>Confidence</span><b>${conf}%</b>
                    <span>Effort</span><b>${f["Development Effort"]} person-months</b>
                </div>
                <div style="margin-top:8px;padding:6px 8px;background:var(--bg-input);border-radius:4px;font-family:var(--font-mono);font-size:10px;color:var(--text-faint)">
                    RICE = (${f["Reach Score"].toLocaleString()} × ${f["Impact Score"]} × ${f["Confidence Score"]}) ÷ ${f["Development Effort"]} = <b style="color:var(--primary)">${Math.round(f["RICE Score"]).toLocaleString()}</b>
                </div>
            </div>`;
    }

    setText('drawer-effort',         f["Development Effort"] + ' PM');
    setText('drawer-cost',           '$' + Math.round(f["Estimated Development Cost"]).toLocaleString());
    setText('drawer-revenue',        '~$' + (f["Revenue Potential"]/1000).toFixed(0) + 'K est.');
    setText('drawer-ai-sentiment',   f["AI Sentiment Score"].toFixed(2));
    setText('drawer-ai-priority',    f["AI Priority Score"].toFixed(1));
    setText('drawer-final-priority', f["Final Priority Score"].toFixed(1));
    setText('drawer-complexity',     f["Technical Complexity"] || '—');
    setText('drawer-risk',           f["Technical Risk"] || '—');
    setText('drawer-quarter',        f["Roadmap Quarter"] === 'Later' ? 'Not Roadmapped' : f["Roadmap Quarter"]);

    // Recommendation engine & "Why this decision?"
    const { action, color, reasons } = generateRecommendation(f);
    const recEl = document.getElementById('drawer-recommendation');
    if (recEl) {
        recEl.innerHTML = `
            <div style="display:inline-block;padding:4px 14px;border-radius:20px;background:${color}22;color:${color};font-weight:800;font-size:13px;letter-spacing:0.03em;margin-bottom:10px">${action}</div>
            <ul style="list-style:none;margin:0;padding:0">
                ${reasons.map(r => `<li style="font-size:12px;color:var(--text-muted);margin-bottom:4px;padding-left:14px;position:relative"><span style="position:absolute;left:0;color:${color}">›</span>${r}</li>`).join('')}
            </ul>`;
    }

    // Pain signal
    const HIGH = masterData.kpis.highPriorityThreshold || 72.0;
    const painEl = document.getElementById('drawer-pain-signal');
    if (painEl) {
        const isHP = f["Final Priority Score"] >= HIGH;
        const isNeg = f["AI Sentiment Score"] <= -0.2;
        if (isHP && isNeg) {
            painEl.style.display = 'block';
            painEl.innerHTML = '<b>⚠ Pain Signal</b> — High-priority feature with negative customer sentiment. Strong indicator of unmet need. Consider expediting.';
        } else painEl.style.display = 'none';
    }

    document.getElementById('drawer').classList.add('open');
}

function generateRecommendation(f) {
    const HIGH = masterData.kpis.highPriorityThreshold || 72.0;
    const q = f["Roadmap Quarter"];
    const dec = f["Product Manager Decision"];
    const score = f["Final Priority Score"];
    const rice = f["RICE Score"];
    const effort = f["Development Effort"];
    const sentiment = f["AI Sentiment Score"];
    const demand = f["Number of Customer Requests"];
    const impact = f["Customer Impact Score"];
    const reasons = [];
    let action, color;

    if (q === 'Q1') {
        action = 'BUILD NOW';
        color = COLORS.success;
        reasons.push('High priority + strong customer demand + favorable impact/effort + available Q1 capacity.');
    } else if (q === 'Q2') {
        action = 'BUILD NEXT';
        color = COLORS.primaryLight;
        reasons.push('Strong product value scheduled for Q2 delivery following immediate Q1 commitments.');
    } else if (q === 'Q3') {
        action = 'PLAN FOR LATER';
        color = COLORS.warning;
        reasons.push('Valuable opportunity allocated to Q3 roadmap horizon.');
    } else if (score >= HIGH) {
        action = 'CAPACITY CONSTRAINED';
        color = COLORS.warning;
        reasons.push(`Meets high-priority threshold (score ${score.toFixed(1)} ≥ ${HIGH.toFixed(0)}) but deferred due to available roadmap capacity limits (130 slots).`);
    } else if (dec === 'Under Review') {
        action = 'UNDER REVIEW';
        color = COLORS.warning;
        reasons.push('Intermediate priority requiring further stakeholder alignment, customer validation, or risk mitigation.');
    } else if (dec === 'Rejected') {
        action = 'DEFER / REJECT';
        color = COLORS.danger;
        reasons.push('PM decision based on low impact relative to technical complexity and effort.');
    } else {
        action = 'BACKLOG';
        color = COLORS.textFaint;
        reasons.push('Standard backlog feature awaiting future prioritization cycles.');
    }

    // Specific supporting signals
    if (rice > 10000) reasons.push(`Exceptional RICE score (${Math.round(rice).toLocaleString()}) — very high ROI per person-month.`);
    else if (rice > 5000) reasons.push(`Strong RICE score (${Math.round(rice).toLocaleString()}) — solid delivery efficiency.`);

    if (demand > 400) reasons.push(`High customer demand — ${demand.toLocaleString()} unique customer requests.`);
    else if (demand > 200) reasons.push(`Moderate customer demand — ${demand.toLocaleString()} unique requests.`);

    if (sentiment <= -0.4) reasons.push(`Severe negative sentiment (${sentiment.toFixed(2)}) — critical customer pain point.`);
    else if (sentiment <= -0.2) reasons.push(`Negative sentiment (${sentiment.toFixed(2)}) — active dissatisfaction signal.`);

    if (impact >= 9) reasons.push(`Top-tier customer impact rating (${impact}/10).`);
    else if (impact >= 7) reasons.push(`High customer impact rating (${impact}/10).`);

    if (effort <= 2) reasons.push(`Quick win opportunity (${effort} PM effort).`);
    else if (effort >= 10) reasons.push(`High implementation effort (${effort} PM) — requires substantial dev capacity.`);

    if (f["MoSCoW Category"] === 'Must Have') reasons.push('MoSCoW: Must Have — essential for core product functionality.');
    if (f["Kano Category"] === 'Basic') reasons.push('Kano: Basic need — foundational customer expectation.');
    if (f["Kano Category"] === 'Delighters') reasons.push('Kano: Delighter — strategic differentiator against competitors.');

    return { action, color, reasons };
}

function closeDetailDrawer() {
    document.getElementById('drawer').classList.remove('open');
}

// ─── EVENT LISTENERS ──────────────────────────────────────────────────────────
function setupEventListeners() {
    // Slicer inputs
    ['slicer-segment','slicer-category','slicer-source','slicer-quarter','slicer-status','slicer-search']
        .forEach(id => document.getElementById(id)?.addEventListener('input', updateDashboard));

    // Rice slider
    const slider = document.getElementById('slicer-rice-min');
    slider?.addEventListener('input', e => {
        const v = parseInt(e.target.value);
        setText('rice-val-display', v >= 1000 ? Math.round(v/1000)+'K' : v);
        updateDashboard();
    });

    // Reset
    document.getElementById('reset-btn')?.addEventListener('click', resetAllFilters);

    // Drawer close
    document.getElementById('drawer-close-btn')?.addEventListener('click', closeDetailDrawer);

    // Matrix toggle (25 / 50 / 100 / All)
    document.getElementById('matrix-limit-toggle')?.addEventListener('click', () => {
        const steps = [25, 50, 100, filteredFeatures.length];
        const ci = steps.findIndex(s => s >= matrixLimit);
        matrixLimit = steps[(ci + 1) % steps.length] || 50;
        renderCharts();
    });

    // Quick filter chips
    document.querySelectorAll('.qf-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            quickFilter = btn.dataset.qf || 'all';
            document.querySelectorAll('.qf-chip').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            updateDashboard();
        });
    });

    // Table sort headers
    document.querySelectorAll('th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            if (sortCol === th.dataset.col) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
            else { sortCol = th.dataset.col; sortDir = 'desc'; }
            renderTable();
        });
    });

    // Clear chart filters
    document.getElementById('chart-filter-clear')?.addEventListener('click', clearChartFilters);

    // Export CSV
    document.getElementById('export-csv-btn')?.addEventListener('click', e => {
        e.preventDefault();
        const rows = [...filteredFeatures].sort((a,b) => b["Final Priority Score"] - a["Final Priority Score"]).slice(0,20);
        if (!rows.length) return;
        const hdr = ['Rank','Feature ID','Feature Name','Priority Score','RICE Score','Revenue Potential Est ($)','Demand (Requests)','Kano Category','MoSCoW Category','PM Decision','Roadmap Quarter'];
        // Use pre-computed global rank map
        const csv = [hdr.join(','), ...rows.map(f => [
            globalRankMap.get(f["Feature ID"]),
            f["Feature ID"],
            `"${f["Feature Name"].replace(/"/g,'""')}"`,
            f["Final Priority Score"].toFixed(1),
            Math.round(f["RICE Score"]),
            Math.round(f["Revenue Potential"]),
            f["Number of Customer Requests"],
            f["Kano Category"],
            f["MoSCoW Category"],
            f["Product Manager Decision"],
            f["Roadmap Quarter"] === 'Later' ? 'Not Roadmapped' : f["Roadmap Quarter"]
        ].join(','))].join('\n');

        const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'feature_prioritization_top20.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    });

    // Escape key to close drawer
    document.addEventListener('keydown', (e) => {
        if (e && e.key === 'Escape') closeDetailDrawer();
    });
}

function resetAllFilters() {
    ['slicer-segment','slicer-category','slicer-source','slicer-quarter','slicer-status'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = 'ALL';
    });
    const s = document.getElementById('slicer-search'); if (s) s.value = '';
    const r = document.getElementById('slicer-rice-min'); if (r) r.value = 0;
    setText('rice-val-display','0');
    matrixLimit = 50; quickFilter = 'all'; chartFilters = { kano: null, decision: null, sentiment: null, rice: null, segment: null };
    document.querySelectorAll('.qf-chip').forEach(b => b.classList.toggle('active', b.dataset.qf === 'all'));
    updateDashboard();
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
}

function truncateText(str, max) {
    return str && str.length > max ? str.slice(0, max - 1) + '…' : (str || '');
}

function escHtml(str) {
    return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function getMoscowBadgeClass(cat) {
    if (cat === 'Must Have')  return 'must';
    if (cat === 'Should Have') return 'should';
    if (cat === 'Could Have')  return 'could';
    return 'wont';
}

// ─── STARTUP ──────────────────────────────────────────────────────────────────
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    initDashboard();
} else {
    document.addEventListener('DOMContentLoaded', initDashboard);
    window.addEventListener('load', initDashboard);
}
