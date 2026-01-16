(function() {
    'use strict';

    // Report configuration
    const REPORTS = {
        demand: {
            src: 'Demand Baseline.html',
            title: 'Demand Baseline'
        },
        inventory: {
            src: 'Inventory Baseline 2025.html',
            title: 'Inventory Baseline'
        },
        network: {
            src: 'DC Transfer Network.html',
            title: 'Network Analysis'
        }
    };

    // Complete TOC data (extracted from actual reports - works with file:// protocol)
    const FALLBACK_TOCS = {
        demand: [
            { text: 'Scope and Assumption', id: 'scope-and-assumption', level: 1 },
            { text: 'Customers', id: 'customers', level: 2 },
            { text: 'By Countries', id: 'by-countries', level: 3 },
            { text: 'By Main Islands', id: 'by-main-islands', level: 3 },
            { text: 'By Customer Channels', id: 'by-customer-channels', level: 3 },
            { text: 'Products', id: 'products', level: 2 },
            { text: 'By Product Categories', id: 'by-product-categories', level: 3 },
            { text: 'By Product Brands', id: 'by-product-brands', level: 3 },
            { text: 'Facilities', id: 'facilities', level: 2 },
            { text: 'By Facility Types', id: 'by-facility-types', level: 3 },
            { text: 'By Facilities', id: 'by-facilities', level: 3 }
        ],
        inventory: [
            { text: 'Scope', id: 'scope', level: 1 },
            { text: 'Assumptions', id: 'assumptions', level: 1 },
            { text: 'Summary', id: 'summary', level: 1 },
            { text: 'By Country', id: 'by-country', level: 2 },
            { text: 'By Facility', id: 'by-facility', level: 2 },
            { text: 'By Category', id: 'by-category', level: 2 },
            { text: 'By ABC Classification', id: 'by-abc-classification', level: 2 },
            { text: 'DOS by Facility', id: 'dos-by-facility', level: 1 },
            { text: 'Capacity Utilization', id: 'capacity-utilization-of-ndc-rdc-dc-direct-dc-satellite-main-island-level', level: 1 },
            { text: 'Average Inventory by Segment', id: 'average-inventory-by-segment---facility', level: 1 }
        ],
        network: [
            { text: 'Assumptions and Scope', id: 'assumptions-and-scope', level: 1 },
            { text: 'Volume per Flow Type', id: 'volume-per-flow-type', level: 1 },
            { text: 'Transfer Flow Map (Unfiltered)', id: 'transfer-flow-map---unfiltered', level: 1 },
            { text: 'Transfer Flow Map (Filtered)', id: 'transfer-flow-map---excluding-minor-flows', level: 1 },
            { text: 'Java Transfer Flow Map', id: 'java-transfer-flow-map---excluding-minor-flows', level: 1 },
            { text: 'High-Volume Transfer Flow Map', id: 'high-volume-transfer-flow-map', level: 1 }
        ]
    };

    // State
    let currentReport = 'demand';
    let scrollSpyCleanup = null;

    // DOM Elements
    let iframe, tocContainer, loadingOverlay, tabs;

    // Initialize when DOM is ready
    function init() {
        iframe = document.getElementById('report-frame');
        tocContainer = document.getElementById('toc-container');
        loadingOverlay = document.getElementById('loading-overlay');
        tabs = document.querySelectorAll('.tab');

        // Set up tab click handlers
        tabs.forEach(tab => {
            tab.addEventListener('click', () => switchReport(tab.dataset.report));
        });

        // Listen for iframe load
        iframe.addEventListener('load', onIframeLoad);

        // Listen for scroll spy messages from iframe
        window.addEventListener('message', onScrollSpyMessage);

        // Show loading initially
        showLoading();
    }

    // Handle scroll spy messages from iframe
    function onScrollSpyMessage(event) {
        if (event.data && event.data.type === 'scrollspy') {
            const sectionId = event.data.sectionId;
            highlightTOCItem(sectionId);
        }
    }

    // Highlight TOC item based on current section
    function highlightTOCItem(sectionId) {
        const tocItems = tocContainer.querySelectorAll('.toc-item');

        // Update active states
        tocItems.forEach(item => {
            item.classList.toggle('active', item.dataset.target === sectionId);
        });

        // Scroll the active TOC item into view
        const activeItem = tocContainer.querySelector('.toc-item.active');
        if (activeItem) {
            activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    // Switch report tab
    function switchReport(reportKey) {
        if (reportKey === currentReport) return;

        // Update active tab
        tabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.report === reportKey);
        });

        // Show loading state
        showLoading();
        tocContainer.innerHTML = '<div class="toc-loading"><div class="spinner"></div><span>Loading...</span></div>';

        // Clean up previous scroll spy
        if (scrollSpyCleanup) {
            scrollSpyCleanup();
            scrollSpyCleanup = null;
        }

        // Load new report
        currentReport = reportKey;
        iframe.src = REPORTS[reportKey].src;
    }

    // Show loading overlay
    function showLoading() {
        loadingOverlay.classList.add('visible');
    }

    // Hide loading overlay
    function hideLoading() {
        loadingOverlay.classList.remove('visible');
    }

    // Handle iframe load complete
    function onIframeLoad() {
        hideLoading();
        // Small delay to ensure DOM is fully ready
        setTimeout(extractTOC, 200);
    }

    // Extract TOC from iframe content
    function extractTOC() {
        try {
            const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;

            // Test if we can access iframe content
            if (!iframeDoc || !iframeDoc.body) {
                throw new Error('Cannot access iframe document');
            }

            // Hide the original report sidebar
            hideOriginalSidebar(iframeDoc);

            // Find sections in the report (R Markdown structure)
            const sections = iframeDoc.querySelectorAll('div.section[class*="level"]');

            if (sections.length === 0) {
                // Try alternative: look for tocify items
                const tocifyItems = iframeDoc.querySelectorAll('.tocify-item');
                if (tocifyItems.length > 0) {
                    buildTOCFromTocify(tocifyItems, iframeDoc);
                    return;
                }
                tocContainer.innerHTML = '<div class="toc-empty">No sections found</div>';
                return;
            }

            // Build TOC from sections
            buildTOCFromSections(sections, iframeDoc);

        } catch (e) {
            // Cross-origin error - use fallback TOC
            console.warn('Cross-origin restriction, using fallback TOC:', e.message);
            useFallbackTOC();
        }
    }

    // Hide original report sidebar
    function hideOriginalSidebar(iframeDoc) {
        try {
            // Check if we already injected styles
            if (iframeDoc.getElementById('viewer-inject-styles')) return;

            const style = iframeDoc.createElement('style');
            style.id = 'viewer-inject-styles';
            style.textContent = `
                /* Hide original TOC sidebar */
                #TOC,
                .tocify,
                .col-sm-4.col-md-3:has(#TOC),
                .col-xs-12.col-sm-4.col-md-3 {
                    display: none !important;
                }

                /* Expand content to full width */
                .toc-content,
                .col-xs-12.col-sm-8.col-md-9 {
                    width: 100% !important;
                    max-width: none !important;
                    margin-left: 0 !important;
                    flex: 1 !important;
                }

                .main-container,
                .container-fluid {
                    max-width: none !important;
                    padding-left: 30px !important;
                    padding-right: 30px !important;
                }

                /* Ensure proper scrolling */
                html, body {
                    overflow-y: auto !important;
                }
            `;
            iframeDoc.head.appendChild(style);
        } catch (e) {
            console.warn('Could not inject styles:', e);
        }
    }

    // Build TOC from section elements
    function buildTOCFromSections(sections, iframeDoc) {
        let html = '';
        const tocItems = [];

        sections.forEach(section => {
            // Determine level from class
            const classes = section.className;
            const levelMatch = classes.match(/level(\d)/);
            const level = levelMatch ? parseInt(levelMatch[1]) : 1;

            // Only show levels 1-3
            if (level > 3) return;

            // Get header text
            const header = section.querySelector('h' + level);
            if (!header) return;

            // Skip TOC-ignore sections
            if (header.classList.contains('toc-ignore')) return;

            // Get text, removing section numbers
            let text = header.textContent.trim();
            text = text.replace(/^\d+(\.\d+)*\s*/, '');

            const id = section.id;
            if (!id) return;

            tocItems.push({ id, level });
            html += `<a class="toc-item level-${level}" data-target="${id}">${text}</a>`;
        });

        tocContainer.innerHTML = html || '<div class="toc-empty">No sections found</div>';

        // Set up click handlers
        setupTOCClickHandlers(iframeDoc);

        // Set up scroll spy
        setupScrollSpy(iframeDoc, tocItems);
    }

    // Build TOC from tocify items (alternative method)
    function buildTOCFromTocify(tocifyItems, iframeDoc) {
        let html = '';
        const tocItems = [];

        tocifyItems.forEach(item => {
            const text = item.textContent.trim().replace(/^\d+(\.\d+)*\s*/, '');
            const dataUnique = item.getAttribute('data-unique');

            // Determine level from parent
            let level = 1;
            const parent = item.closest('.tocify-subheader');
            if (parent) {
                const tag = parent.getAttribute('data-tag');
                level = tag ? Math.min(parseInt(tag), 3) : 2;
            }

            if (dataUnique) {
                tocItems.push({ id: dataUnique, level });
                html += `<a class="toc-item level-${level}" data-target="${dataUnique}">${text}</a>`;
            }
        });

        tocContainer.innerHTML = html || '<div class="toc-empty">No sections found</div>';
        setupTOCClickHandlers(iframeDoc);
        setupScrollSpy(iframeDoc, tocItems);
    }

    // Set up click handlers for TOC items
    function setupTOCClickHandlers(iframeDoc) {
        tocContainer.querySelectorAll('.toc-item').forEach(item => {
            item.addEventListener('click', () => {
                const targetId = item.dataset.target;
                scrollToSection(targetId, iframeDoc);

                // Update active state
                tocContainer.querySelectorAll('.toc-item').forEach(i => {
                    i.classList.toggle('active', i === item);
                });
            });
        });
    }

    // Scroll to section in iframe
    function scrollToSection(sectionId, iframeDoc) {
        try {
            const section = iframeDoc.getElementById(sectionId);
            if (section) {
                section.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        } catch (e) {
            console.error('Could not scroll to section:', e);
        }
    }

    // Setup scroll spy to highlight current section
    function setupScrollSpy(iframeDoc, tocItems) {
        const iframeWindow = iframe.contentWindow;
        let ticking = false;

        const onScroll = () => {
            if (!ticking) {
                requestAnimationFrame(() => {
                    updateActiveSection(iframeDoc, iframeWindow, tocItems);
                    ticking = false;
                });
                ticking = true;
            }
        };

        iframeWindow.addEventListener('scroll', onScroll);

        // Store cleanup function
        scrollSpyCleanup = () => {
            try {
                iframeWindow.removeEventListener('scroll', onScroll);
            } catch (e) {
                // Ignore if window is already gone
            }
        };

        // Initial update
        updateActiveSection(iframeDoc, iframeWindow, tocItems);
    }

    // Update active TOC item based on scroll position
    function updateActiveSection(iframeDoc, iframeWindow, tocItems) {
        try {
            const scrollTop = iframeWindow.scrollY || iframeDoc.documentElement.scrollTop || 0;
            let activeId = null;

            // Find the section that's currently in view
            for (const item of tocItems) {
                const section = iframeDoc.getElementById(item.id);
                if (section) {
                    const rect = section.getBoundingClientRect();
                    if (rect.top <= 150) {
                        activeId = item.id;
                    }
                }
            }

            // Update TOC highlighting
            if (activeId) {
                tocContainer.querySelectorAll('.toc-item').forEach(item => {
                    item.classList.toggle('active', item.dataset.target === activeId);
                });
            }
        } catch (e) {
            // Ignore scroll spy errors
        }
    }

    // Fallback TOC for cross-origin scenarios (file:// protocol)
    function useFallbackTOC() {
        const toc = FALLBACK_TOCS[currentReport] || [];

        if (toc.length === 0) {
            tocContainer.innerHTML = '<div class="toc-empty">Table of contents unavailable</div>';
            return;
        }

        let html = toc.map(item =>
            `<a class="toc-item level-${item.level}" data-target="${item.id}">${item.text}</a>`
        ).join('');

        tocContainer.innerHTML = html;

        // Set up click handlers using URL hash navigation (works with file://)
        tocContainer.querySelectorAll('.toc-item').forEach(item => {
            item.addEventListener('click', () => {
                const targetId = item.dataset.target;

                // Use hash navigation - works even with cross-origin restrictions
                const currentSrc = iframe.src.split('#')[0];
                iframe.src = currentSrc + '#' + targetId;

                // Update active state
                tocContainer.querySelectorAll('.toc-item').forEach(i => {
                    i.classList.toggle('active', i === item);
                });
            });
        });
    }

    // Start the application
    document.addEventListener('DOMContentLoaded', init);
})();
