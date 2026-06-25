/**
 * QuizCraft - certificates.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Certificate system:
 *   Level 1 – Topic Certificate   (score ≥ 60% on any topic)
 *   Level 2 – Category Certificate (complete all topics in a category)
 *   Level 3 – Grand Master Certificate (complete all categories)
 *
 * Features:
 *   - Renders certificate HTML for preview
 *   - Downloads as PDF via jsPDF (CDN)
 *   - Generates QR code via qrcode.js (CDN)
 *   - Grades: Bronze (60–74%), Silver (75–89%), Gold (90–100%)
 *   - Certificate history (My Certificates page)
 *   - Category completion tracker
 *
 * Depends on: storage.js
 * CDN deps (loaded in index.html): jsPDF, QRCode.js
 */

'use strict';

const CertificateManager = (() => {

  // ─── Grade Config ─────────────────────────────────────────────────────────────
  const GRADES = {
    Gold:   { min: 90,  color: '#f59e0b', bg: 'linear-gradient(135deg,#78350f,#92400e)',  badge: '🥇', border: '#f59e0b' },
    Silver: { min: 75,  color: '#94a3b8', bg: 'linear-gradient(135deg,#1e293b,#334155)',  badge: '🥈', border: '#94a3b8' },
    Bronze: { min: 60,  color: '#b45309', bg: 'linear-gradient(135deg,#1c1917,#292524)',  badge: '🥉', border: '#b45309' },
    None:   { min: 0,   color: '#6b7280', bg: 'linear-gradient(135deg,#111827,#1f2937)', badge: '📜', border: '#6b7280' }
  };

  // ─── Level Definitions ────────────────────────────────────────────────────────
  const LEVEL_CONFIG = {
    1: { label: 'Topic Certificate',    icon: '📜', colorClass: 'cert-level-1' },
    2: { label: 'Category Certificate', icon: '🏆', colorClass: 'cert-level-2' },
    3: { label: 'Grand Master',         icon: '👑', colorClass: 'cert-level-3' }
  };

  // ─── Certificate Eligibility ──────────────────────────────────────────────────

  /**
   * Check if a Level 2 category certificate should be awarded.
   * Requires all topics in the category to have been attempted at 60%+.
   * @param {string} category
   * @returns {{ eligible: boolean, completed: number, total: number, pct: number }}
   */
  function checkCategoryCompletion(category) {
    const topics  = QuizEngine.getTopicsByCategory(category);
    const certs   = Storage.Certificates.get().filter(c => c.category === category && c.level === 1);
    const completed = topics.filter(t => certs.some(c => c.topic === t.name));

    const pct      = topics.length > 0 ? Math.round((completed.length / topics.length) * 100) : 0;
    const eligible = pct === 100 && topics.length > 0;

    if (eligible) {
      const avgScore = Math.round(certs.reduce((s, c) => s + c.percentage, 0) / certs.length);
      return { eligible, completed: completed.length, total: topics.length, pct, avgScore };
    }

    return { eligible, completed: completed.length, total: topics.length, pct, avgScore: 0 };
  }

  /**
   * Check if Grand Master certificate is earnable.
   * @returns {{ eligible: boolean, categoriesDone: number, total: number }}
   */
  function checkGrandMasterEligibility() {
    const categories = QuizEngine.getCategories();
    const l2Certs    = Storage.Certificates.get().filter(c => c.level === 2);
    const done       = categories.filter(cat => l2Certs.some(c => c.category === cat));

    return {
      eligible:      done.length === categories.length && categories.length > 0,
      categoriesDone: done.length,
      total:         categories.length
    };
  }

  // ─── Auto-award Certificates ──────────────────────────────────────────────────

  /**
   * Called after each quiz result. Issues Level 1; checks for Level 2 and 3.
   * @param {Object} result – from QuizEngine.submitSession()
   * @returns {{ l1, l2, l3 }} awarded certificates (null if not earned)
   */
  function processCertificates(result) {
    const awards = { l1: null, l2: null, l3: null };
    if (!result || result.percentage < 60) return awards;

    const profile = Storage.UserProfile.get();

    // ── Level 1 ──────────────────────────────────────────
    awards.l1 = Storage.Certificates.add({
      level:      1,
      topic:      result.topic,
      category:   result.category,
      userName:   profile.name || 'Learner',
      score:      result.score,
      percentage: result.percentage,
      grade:      _getGrade(result.percentage),
      language:   result.language
    });

    // ── Level 2 ──────────────────────────────────────────
    const catCheck = checkCategoryCompletion(result.category);
    if (catCheck.eligible) {
      const existing = Storage.Certificates.get().find(
        c => c.level === 2 && c.category === result.category
      );
      if (!existing) {
        awards.l2 = Storage.Certificates.add({
          level:      2,
          topic:      result.category,
          category:   result.category,
          userName:   profile.name || 'Learner',
          score:      catCheck.avgScore,
          percentage: catCheck.avgScore,
          grade:      _getGrade(catCheck.avgScore),
          language:   result.language
        });
      }
    }

    // ── Level 3 ──────────────────────────────────────────
    const gmCheck = checkGrandMasterEligibility();
    if (gmCheck.eligible) {
      const existing = Storage.Certificates.get().find(c => c.level === 3);
      if (!existing) {
        awards.l3 = Storage.Certificates.add({
          level:      3,
          topic:      'Grand Master',
          category:   'All Categories',
          userName:   profile.name || 'Learner',
          score:      100,
          percentage: 100,
          grade:      'Gold',
          language:   result.language
        });
        Storage.Achievements.unlock('grand_master');
      }
    }

    return awards;
  }

  // ─── HTML Certificate Renderer ────────────────────────────────────────────────

  /**
   * Render certificate HTML (used in modal preview and PDF generation).
   * @param {Object} cert  – certificate object from Storage.Certificates
   * @returns {string}     HTML string
   */
  function renderCertificateHTML(cert) {
    const grade  = GRADES[cert.grade] || GRADES.Bronze;
    const level  = LEVEL_CONFIG[cert.level] || LEVEL_CONFIG[1];
    const date   = new Date(cert.issuedAt).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'long', year: 'numeric'
    });

    const levelTitle = cert.level === 3 ? 'Ultimate Quiz Champion'
                     : cert.level === 2 ? `${cert.category} Specialist`
                     : `${cert.topic} Certificate`;

    return `
      <div class="qc-cert" id="cert-${cert.id}" style="
        background: ${grade.bg};
        border: 3px solid ${grade.color};
        border-radius: 16px;
        padding: 40px;
        max-width: 700px;
        margin: 0 auto;
        position: relative;
        font-family: 'Georgia', serif;
        color: #f1f5f9;
        box-shadow: 0 0 40px ${grade.color}44, 0 0 0 1px ${grade.color}22;
      ">
        <!-- Corner ornaments -->
        <div class="qc-cert__corner qc-cert__corner--tl">✦</div>
        <div class="qc-cert__corner qc-cert__corner--tr">✦</div>
        <div class="qc-cert__corner qc-cert__corner--bl">✦</div>
        <div class="qc-cert__corner qc-cert__corner--br">✦</div>

        <!-- Header -->
        <div class="text-center mb-3">
          <div style="font-size:2.5rem;margin-bottom:4px">${level.icon}</div>
          <div style="
            font-size:0.7rem;letter-spacing:4px;text-transform:uppercase;
            color:${grade.color};margin-bottom:8px;font-family:sans-serif;
          ">QuizCraft · ${level.label}</div>
          <h2 style="
            font-size:1.6rem;font-weight:700;color:#fff;margin:0;
            text-shadow:0 2px 8px rgba(0,0,0,0.4);
          ">Certificate of Achievement</h2>
          <div style="
            width:60px;height:2px;background:${grade.color};
            margin:12px auto;border-radius:2px;
          "></div>
        </div>

        <!-- Body -->
        <div class="text-center mb-3">
          <p style="font-size:0.85rem;color:#94a3b8;margin-bottom:4px;font-family:sans-serif;">
            This is to certify that
          </p>
          <h3 style="
            font-size:2rem;font-weight:700;color:${grade.color};
            margin:0 0 4px;text-shadow:0 0 20px ${grade.color}66;
          ">${cert.userName}</h3>
          <p style="font-size:0.85rem;color:#94a3b8;margin-bottom:12px;font-family:sans-serif;">
            has successfully completed
          </p>
          <h4 style="
            font-size:1.3rem;font-weight:600;color:#fff;margin:0 0 4px;
            border:1px solid ${grade.color}44;border-radius:8px;
            padding:8px 20px;display:inline-block;
            background:rgba(255,255,255,0.05);
          ">${levelTitle}</h4>
        </div>

        <!-- Score -->
        <div class="text-center mb-4">
          <div style="display:inline-flex;gap:24px;align-items:center">
            <div style="text-align:center">
              <div style="font-size:2rem;font-weight:700;color:${grade.color}">${cert.percentage}%</div>
              <div style="font-size:0.7rem;color:#94a3b8;font-family:sans-serif;letter-spacing:2px">SCORE</div>
            </div>
            <div style="width:1px;height:40px;background:${grade.color}44"></div>
            <div style="text-align:center">
              <div style="font-size:1.8rem">${grade.badge}</div>
              <div style="font-size:0.7rem;color:#94a3b8;font-family:sans-serif;letter-spacing:2px">${cert.grade.toUpperCase()}</div>
            </div>
            <div style="width:1px;height:40px;background:${grade.color}44"></div>
            <div style="text-align:center">
              <div style="font-size:0.9rem;font-weight:600;color:#f1f5f9">${date}</div>
              <div style="font-size:0.7rem;color:#94a3b8;font-family:sans-serif;letter-spacing:2px">DATE ISSUED</div>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="d-flex justify-content-between align-items-end mt-2">
          <!-- Signature -->
          <div style="text-align:center">
            <div style="
              font-family:'Dancing Script',cursive,serif;
              font-size:1.4rem;color:#f1f5f9;
              border-bottom:1px solid ${grade.color}88;
              padding-bottom:4px;margin-bottom:4px;
            ">QuizCraft Team</div>
            <div style="font-size:0.65rem;color:#94a3b8;font-family:sans-serif;letter-spacing:1px">
              AUTHORIZED SIGNATURE
            </div>
          </div>

          <!-- QR Code placeholder (filled by JS) -->
          <div style="text-align:center">
            <div id="cert-qr-${cert.id}" style="
              background:#fff;padding:6px;border-radius:6px;
              width:64px;height:64px;display:flex;align-items:center;justify-content:center;
            "></div>
            <div style="font-size:0.65rem;color:#94a3b8;font-family:sans-serif;margin-top:4px;">
              VERIFY
            </div>
          </div>

          <!-- Logo -->
          <div style="text-align:center">
            <div style="font-size:1.4rem;font-weight:700;color:#fff">🧠 QuizCraft</div>
            <div style="font-size:0.65rem;color:#94a3b8;font-family:sans-serif;letter-spacing:1px">
              CERT ID: ${cert.certificateId}
            </div>
          </div>
        </div>
      </div>`;
  }

  // ─── QR Code ──────────────────────────────────────────────────────────────────

  /**
   * Generate a QR code inside a container element.
   * Falls back to a text display if QRCode.js is not loaded.
   * @param {string} containerId
   * @param {string} text  – text to encode (cert ID or verify URL)
   */
  function generateQR(containerId, text) {
    const el = document.getElementById(containerId);
    if (!el) return;

    if (window.QRCode) {
      el.innerHTML = '';
      new QRCode(el, {
        text:          text,
        width:         52,
        height:        52,
        colorDark:     '#000000',
        colorLight:    '#ffffff',
        correctLevel:  QRCode.CorrectLevel.M
      });
    } else {
      // Fallback: show cert ID as small text
      el.style.fontSize    = '7px';
      el.style.wordBreak   = 'break-all';
      el.style.color       = '#000';
      el.style.fontFamily  = 'monospace';
      el.textContent       = text;
    }
  }

  // ─── PDF Download ─────────────────────────────────────────────────────────────

  /**
   * Download a certificate as PDF using jsPDF.
   * Falls back to print dialog if jsPDF is not available.
   * @param {Object} cert
   */
  async function downloadPDF(cert) {
    const certEl = document.getElementById(`cert-${cert.id}`);
    if (!certEl) {
      console.warn('[Cert] Certificate element not found in DOM');
      return;
    }

    // Prefer html2canvas + jsPDF pipeline
    if (window.html2canvas && window.jspdf) {
      try {
        const canvas = await html2canvas(certEl, {
          scale:           2,
          backgroundColor: null,
          useCORS:         true
        });
        const { jsPDF } = window.jspdf;
        const pdf  = new jsPDF({ orientation: 'landscape', unit: 'px', format: [canvas.width / 2, canvas.height / 2] });
        const imgData = canvas.toDataURL('image/png');
        pdf.addImage(imgData, 'PNG', 0, 0, canvas.width / 2, canvas.height / 2);
        pdf.save(`QuizCraft_Certificate_${cert.certificateId}.pdf`);
        return;
      } catch (err) {
        console.warn('[Cert] html2canvas failed, falling back to print:', err);
      }
    }

    // Fallback: print
    _printCertificate(cert);
  }

  /**
   * Open a print-friendly version of the certificate.
   * @param {Object} cert
   */
  function _printCertificate(cert) {
    const html = renderCertificateHTML(cert);
    const win  = window.open('', '_blank', 'width=800,height=600');
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>QuizCraft Certificate – ${cert.certificateId}</title>
          <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">
          <style>
            body { margin: 0; padding: 20px; background: #0f0f1a; }
            .qc-cert__corner {
              position: absolute; font-size: 1.2rem; color: currentColor; opacity: 0.4;
            }
            .qc-cert__corner--tl { top: 12px; left: 16px; }
            .qc-cert__corner--tr { top: 12px; right: 16px; }
            .qc-cert__corner--bl { bottom: 12px; left: 16px; }
            .qc-cert__corner--br { bottom: 12px; right: 16px; }
            @media print {
              body { background: white; padding: 0; }
              .no-print { display: none !important; }
            }
          </style>
        </head>
        <body>
          ${html}
          <div class="text-center mt-4 no-print">
            <button onclick="window.print()" class="btn btn-primary">🖨️ Print</button>
            <button onclick="window.close()" class="btn btn-secondary ms-2">✕ Close</button>
          </div>
          <script>
            window.onload = function() {
              // Auto-trigger print
            };
          <\/script>
        </body>
      </html>`);
    win.document.close();
  }

  // ─── Share Certificate ────────────────────────────────────────────────────────

  /**
   * Share the certificate (Web Share API or clipboard fallback).
   * @param {Object} cert
   */
  async function shareCertificate(cert) {
    const text = `🎓 I earned the ${cert.topic} Certificate on QuizCraft!\n`
               + `Score: ${cert.percentage}% (${cert.grade})\n`
               + `Cert ID: ${cert.certificateId}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: 'QuizCraft Certificate', text });
        return;
      } catch { /* user cancelled */ }
    }

    // Clipboard fallback
    try {
      await navigator.clipboard.writeText(text);
      _toast('Certificate details copied to clipboard!');
    } catch {
      _toast('Copy this: ' + cert.certificateId);
    }
  }

  // ─── Certificate List (My Certificates Page) ──────────────────────────────────

  /**
   * Render the certificate gallery into a container.
   * @param {string} containerId
   */
  function renderCertificateGallery(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const certs    = Storage.Certificates.get();
    const profile  = Storage.UserProfile.get();
    const categories = QuizEngine.getCategories();

    // Group by level
    const byLevel = { 1: [], 2: [], 3: [] };
    certs.forEach(c => (byLevel[c.level] || []).push(c));

    container.innerHTML = `
      <!-- Progress Overview -->
      <div class="qc-card mb-4">
        <div class="qc-card__header">
          <span class="qc-card__icon">📊</span>
          <h6 class="qc-card__title">Certificate Progress</h6>
        </div>
        <div class="p-3">
          ${_categoryProgressBars(categories)}
        </div>
      </div>

      <!-- Level 3 Grand Master -->
      ${byLevel[3].length ? `
        <div class="mb-4">
          <h6 class="text-warning mb-3">👑 Grand Master</h6>
          <div class="row g-3">${byLevel[3].map(c => _certCard(c)).join('')}</div>
        </div>` : ''}

      <!-- Level 2 Category Certificates -->
      ${byLevel[2].length ? `
        <div class="mb-4">
          <h6 class="text-info mb-3">🏆 Category Certificates</h6>
          <div class="row g-3">${byLevel[2].map(c => _certCard(c)).join('')}</div>
        </div>` : ''}

      <!-- Level 1 Topic Certificates -->
      <div class="mb-4">
        <h6 class="text-light mb-3">📜 Topic Certificates</h6>
        ${byLevel[1].length
          ? `<div class="row g-3">${byLevel[1].map(c => _certCard(c)).join('')}</div>`
          : '<p class="text-muted small">Score 60%+ on any topic to earn your first certificate!</p>'}
      </div>`;
  }

  /**
   * Render a certificate preview modal — called when a cert card is clicked.
   * @param {string} certId  – Storage cert ID
   */
  function previewCertificate(certId) {
    const cert = Storage.Certificates.get().find(c => c.id === certId);
    if (!cert) return;

    const grade = GRADES[cert.grade] || GRADES.Bronze;

    // Inject into modal
    const modal = document.getElementById('certModal');
    if (!modal) return;

    const body = modal.querySelector('#certModalBody');
    if (body) body.innerHTML = renderCertificateHTML(cert);

    // Set modal action buttons
    const dlBtn = modal.querySelector('#certDownloadBtn');
    const shBtn = modal.querySelector('#certShareBtn');
    if (dlBtn) dlBtn.onclick = () => downloadPDF(cert);
    if (shBtn) shBtn.onclick = () => shareCertificate(cert);

    // Generate QR
    setTimeout(() => generateQR(`cert-qr-${cert.id}`, cert.certificateId), 100);

    // Show modal
    const bsModal = new bootstrap.Modal(modal);
    bsModal.show();
  }

  // ─── HTML Helpers ─────────────────────────────────────────────────────────────

  function _certCard(cert) {
    const grade  = GRADES[cert.grade] || GRADES.Bronze;
    const level  = LEVEL_CONFIG[cert.level] || LEVEL_CONFIG[1];
    const date   = new Date(cert.issuedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

    return `
      <div class="col-md-4 col-sm-6">
        <div class="qc-cert-card" onclick="CertificateManager.previewCertificate('${cert.id}')"
             style="border-color:${grade.color}55;cursor:pointer;">
          <div class="qc-cert-card__badge" style="color:${grade.color}">${grade.badge} ${cert.grade}</div>
          <div class="qc-cert-card__icon">${level.icon}</div>
          <div class="qc-cert-card__topic">${cert.topic}</div>
          <div class="qc-cert-card__score" style="color:${grade.color}">${cert.percentage}%</div>
          <div class="qc-cert-card__date text-muted small">${date}</div>
          <div class="qc-cert-card__id text-muted" style="font-size:0.65rem">${cert.certificateId}</div>
          <div class="qc-cert-card__actions mt-2">
            <button class="btn btn-sm" style="border-color:${grade.color};color:${grade.color}"
                    onclick="event.stopPropagation();CertificateManager.downloadPDF(Storage.Certificates.get().find(c=>c.id==='${cert.id}'))">
              ⬇ PDF
            </button>
            <button class="btn btn-sm ms-1" style="border-color:${grade.color};color:${grade.color}"
                    onclick="event.stopPropagation();CertificateManager.shareCertificate(Storage.Certificates.get().find(c=>c.id==='${cert.id}'))">
              📤 Share
            </button>
          </div>
        </div>
      </div>`;
  }

  function _categoryProgressBars(categories) {
    if (!categories.length) return '<p class="text-muted small">No categories found.</p>';

    return categories.map(cat => {
      const check  = checkCategoryCompletion(cat);
      const hasL2  = Storage.Certificates.get().some(c => c.level === 2 && c.category === cat);
      const color  = hasL2 ? '#22c55e' : check.pct >= 50 ? '#f59e0b' : '#6366f1';

      return `
        <div class="mb-3">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <span class="text-light small">${cat}</span>
            <div class="d-flex align-items-center gap-2">
              ${hasL2 ? '<span class="badge bg-success">✓ Certified</span>' : ''}
              <span class="text-muted small">${check.completed}/${check.total} topics</span>
            </div>
          </div>
          <div class="progress" style="height:6px;border-radius:3px;background:rgba(255,255,255,0.1)">
            <div class="progress-bar" style="width:${check.pct}%;background:${color};border-radius:3px;transition:width 0.6s ease"></div>
          </div>
        </div>`;
    }).join('');
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  function _getGrade(pct) {
    if (pct >= 90) return 'Gold';
    if (pct >= 75) return 'Silver';
    if (pct >= 60) return 'Bronze';
    return 'None';
  }

  function _toast(msg) {
    if (window.App?.showToast) { window.App.showToast(msg); return; }
    const div = Object.assign(document.createElement('div'), {
      textContent: msg,
      style: 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#1e1b4b;color:#fff;padding:10px 20px;border-radius:8px;z-index:9999;font-size:14px'
    });
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 3000);
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return {
    processCertificates,
    checkCategoryCompletion,
    checkGrandMasterEligibility,
    renderCertificateHTML,
    renderCertificateGallery,
    previewCertificate,
    generateQR,
    downloadPDF,
    shareCertificate,
    GRADES,
    LEVEL_CONFIG
  };

})();

window.CertificateManager = CertificateManager;
