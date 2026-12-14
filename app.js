const categories = [
  'ทั้งหมด',
  'ผลงานวิชาชีพ',
  'นวัตกรรมและสิ่งประดิษฐ์',
  'โครงงานและงานวิจัย',
  'สื่อดิจิทัลและการออกแบบ',
  'กิจกรรมและจิตอาสา',
];

const storageKey = 'learnfolio.projects.v1';
const backupEndpoint = 'https://script.google.com/macros/s/AKfycbx_ch_NmpYTVHSq4BJxclxVuW1eSytQ1ZFsIfaJW_vEn9AiVQIwPpyffB75rnjiux7hMg/exec';
const projectGrid = document.querySelector('#projectGrid');
const emptyState = document.querySelector('#emptyState');
const searchInput = document.querySelector('#searchInput');
const sortSelect = document.querySelector('#sortSelect');
const filterPills = document.querySelector('#filterPills');
const categoryGrid = document.querySelector('#categoryGrid');
const resultsLabel = document.querySelector('#resultsLabel');
const dialog = document.querySelector('#submitDialog');
const projectDialog = document.querySelector('#projectDialog');
const projectDetailContent = document.querySelector('#projectDetailContent');
const submitForm = document.querySelector('#submitForm');
const fileInput = document.querySelector('#workFile');
const fileName = document.querySelector('#fileName');
const formError = document.querySelector('#formError');
const toast = document.querySelector('#toast');
const backupAllButton = document.querySelector('#backupAll');

let selectedCategory = 'ทั้งหมด';
let toastTimer;
let cloudProjects = null;
const locallyDeletedProjectIds = new Set();

function getUserProjects() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    console.error('Unable to read saved portfolio entries:', error);
    return [];
  }
}

function saveUserProjects(projects) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(projects));
    return true;
  } catch (error) {
    console.error('Unable to save portfolio entry:', error);
    return false;
  }
}

function allProjects() {
  const savedProjects = getUserProjects()
    .filter((project) => !locallyDeletedProjectIds.has(String(project.id)));
  if (cloudProjects === null) return savedProjects;
  const visibleCloudProjects = cloudProjects
    .filter((project) => !locallyDeletedProjectIds.has(String(project.id)));
  const cloudIds = new Set(visibleCloudProjects.map((project) => project.id));
  const pendingProjects = savedProjects.filter((project) => !cloudIds.has(project.id));
  return [...visibleCloudProjects, ...pendingProjects];
}

function formatDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function getHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function getDriveImageFallbacks(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== 'drive.google.com') return [];
    const fileId = url.searchParams.get('id');
    if (!fileId) return [];
    return [
      `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`,
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`,
    ];
  } catch {
    return [];
  }
}

function bindProjectImageFallbacks(container) {
  container.querySelectorAll('img[data-drive-fallback]').forEach((image) => {
    const fallbackUrls = getDriveImageFallbacks(image.src);
    let fallbackIndex = 0;
    image.addEventListener('error', () => {
      if (fallbackIndex < fallbackUrls.length) {
        image.src = fallbackUrls[fallbackIndex];
        fallbackIndex += 1;
        return;
      }

      const placeholder = document.createElement('span');
      placeholder.className = 'cover-emoji';
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.textContent = '✨';
      image.replaceWith(placeholder);
    });
  });
}

function renderCategoryCounts(projects) {
  document.querySelectorAll('[data-count]').forEach((counter) => {
    const category = counter.dataset.count;
    const count = category === 'ทั้งหมด'
      ? projects.length
      : projects.filter((project) => project.category === category).length;
    counter.textContent = `${count} ผลงาน`;
  });
}

function renderFilters() {
  filterPills.innerHTML = categories.map((category) => `
    <button class="filter-pill${selectedCategory === category ? ' active' : ''}"
      type="button" data-filter="${escapeHtml(category)}"
      aria-pressed="${selectedCategory === category}">
      ${escapeHtml(category)}
    </button>
  `).join('');
}

function renderProjects() {
  const projects = allProjects();
  const query = searchInput.value.trim().toLocaleLowerCase('th');
  const filtered = projects.filter((project) => {
    const matchesCategory = selectedCategory === 'ทั้งหมด' || project.category === selectedCategory;
    const searchable = `${project.title} ${project.author} ${project.school || ''} ${project.category} ${project.description} ${project.link || ''}`.toLocaleLowerCase('th');
    return matchesCategory && searchable.includes(query);
  });

  filtered.sort((first, second) => {
    const difference = new Date(second.date) - new Date(first.date);
    return sortSelect.value === 'newest' ? difference : -difference;
  });

  resultsLabel.textContent = `${filtered.length} ผลงาน`;
  emptyState.hidden = filtered.length !== 0;
  projectGrid.hidden = filtered.length === 0;
  projectGrid.innerHTML = filtered.map((project) => {
    const coverContent = project.image
      ? `<img data-drive-fallback src="${escapeHtml(project.image)}" alt="ภาพผลงาน ${escapeHtml(project.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
      : `<span class="cover-emoji" aria-hidden="true">${escapeHtml(project.emoji || '✨')}</span>`;
    const safeProjectUrl = getHttpUrl(project.link);
    const projectLink = safeProjectUrl
      ? `<a class="project-link" href="${escapeHtml(safeProjectUrl)}" target="_blank" rel="noopener noreferrer">ดูผลงานออนไลน์ <span aria-hidden="true">↗</span></a>`
      : '';
    const initial = Array.from(project.author || '?')[0];

    return `
      <article class="project-card">
        <div class="project-cover" style="--cover:${escapeHtml(project.cover || '#eeedff')}">
          ${coverContent}
          <span class="project-badge">${escapeHtml(project.category)}</span>
        </div>
        <div class="project-body">
          <h3 class="project-title">${escapeHtml(project.title)}</h3>
          <p class="project-description">${escapeHtml(project.description)}</p>
          <button class="project-details-button" type="button" data-view-project="${escapeHtml(project.id)}">
            ดูรายละเอียดผลงาน <span aria-hidden="true">↗</span>
          </button>
          ${projectLink}
          <div class="project-meta">
            <div class="author">
              <span class="author-avatar">${escapeHtml(initial)}</span>
              <span class="author-info">
                <b>${escapeHtml(project.author)}</b>
                <small>${escapeHtml(project.school || 'ผู้เรียน')}</small>
              </span>
            </div>
            <time class="project-date" datetime="${escapeHtml(project.date)}">${formatDate(project.date)}</time>
          </div>
        </div>
      </article>
    `;
  }).join('');
  bindProjectImageFallbacks(projectGrid);
}

function showProjectDetails(projectId) {
  const project = allProjects().find((item) => String(item.id) === projectId);
  if (!project) {
    showToast('ไม่พบผลงานนี้ กรุณารีเฟรชรายการ');
    return;
  }

  const imageContent = project.image
    ? `<img data-drive-fallback src="${escapeHtml(project.image)}" alt="ภาพผลงาน ${escapeHtml(project.title)}" decoding="async" referrerpolicy="no-referrer" />`
    : `<span class="cover-emoji" aria-hidden="true">${escapeHtml(project.emoji || '✨')}</span>`;
  const safeProjectUrl = getHttpUrl(project.link);
  const projectLink = safeProjectUrl
    ? `<a class="button button-primary project-detail-link" href="${escapeHtml(safeProjectUrl)}" target="_blank" rel="noopener noreferrer">เปิดผลงานออนไลน์ <span aria-hidden="true">↗</span></a>`
    : '';

  projectDetailContent.innerHTML = `
    <div class="project-detail-cover" style="--cover:${escapeHtml(project.cover || '#eeedff')}">
      ${imageContent}
    </div>
    <div class="project-detail-body">
      <span class="project-detail-category">${escapeHtml(project.category)}</span>
      <h2 id="projectDetailTitle">${escapeHtml(project.title)}</h2>
      <p class="project-detail-description">${escapeHtml(project.description)}</p>
      <div class="project-detail-meta">
        <div><b>ผู้จัดทำ</b><span>${escapeHtml(project.author)}</span></div>
        <div><b>สถานศึกษา / สาขาวิชา</b><span>${escapeHtml(project.school || 'ผู้เรียน')}</span></div>
        <div><b>วันที่บันทึก</b><span>${escapeHtml(formatDate(project.date))}</span></div>
      </div>
      <div class="project-detail-actions">
        ${projectLink}
        <button class="button button-outline project-delete-button" type="button" data-delete-project="${escapeHtml(project.id)}">ลบผลงาน</button>
      </div>
    </div>
  `;
  bindProjectImageFallbacks(projectDetailContent);
  projectDialog.showModal();
}

async function deleteProject(projectId, button) {
  const project = allProjects().find((item) => String(item.id) === projectId);
  if (!project) {
    showToast('ไม่พบผลงานนี้ กรุณารีเฟรชรายการ');
    return;
  }
  if (!window.confirm(`ผู้เข้าชมทุกคนสามารถลบผลงานได้ ยืนยันลบ “${project.title}” จากหน้าเว็บและ Google Sheets รวมถึงย้ายภาพไปถังขยะหรือไม่?`)) {
    return;
  }

  button.disabled = true;
  const deleteId = `delete_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  try {
    await fetch(backupEndpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'deleteProject',
        deleteId,
        projectId,
      }),
    });

    const deadline = Date.now() + 15000;
    let confirmed = false;
    while (Date.now() < deadline) {
      const status = await getGoogleJsonp({ action: 'deleteStatus', deleteId });
      if (status.error) throw new Error(status.error);
      if (status.found) {
        confirmed = true;
        break;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 800));
    }
    if (!confirmed) throw new Error('ยังไม่ได้รับการยืนยันการลบจาก Apps Script');

    const result = await getGoogleJsonp({ action: 'projects' });
    if (!Array.isArray(result.projects) || result.projects.some((item) => String(item.id) === projectId)) {
      throw new Error('ยืนยันการลบแล้ว แต่รายการยังปรากฏใน Google Sheets');
    }

    cloudProjects = result.projects;
    locallyDeletedProjectIds.add(projectId);
    const localSaved = saveUserProjects(getUserProjects()
      .filter((item) => String(item.id) !== projectId));
    render();
    projectDialog.close();
    showToast(localSaved
      ? 'ลบผลงานและย้ายภาพไปถังขยะแล้ว'
      : 'ลบจาก Google Sheets แล้ว แต่ลบสำเนาในเบราว์เซอร์ไม่สำเร็จ');
  } catch (error) {
    console.error('Project deletion failed:', error);
    showToast(`ลบผลงานไม่สำเร็จ: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

function render() {
  const projects = allProjects();
  renderCategoryCounts(projects);
  renderFilters();
  renderProjects();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3000);
}

function getGoogleJsonp(parameters) {
  return new Promise((resolve, reject) => {
    const callbackName = `learnfolioBackup_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    let timer;
    const cleanup = () => {
      window.clearTimeout(timer);
      delete window[callbackName];
      script.remove();
    };

    window[callbackName] = (result) => {
      cleanup();
      if (!result || result.ok !== true) {
        reject(new Error(result && result.message
          ? result.message
          : 'Apps Script ตอบกลับข้อมูลไม่ถูกต้อง'));
        return;
      }
      resolve(result);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error('ตรวจสอบ Apps Script ไม่ได้ กรุณาตรวจการ Deploy และสิทธิ์การเข้าถึง'));
    };
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('หมดเวลารอคำตอบจาก Apps Script'));
    }, 5000);
    const query = new URLSearchParams({
      ...parameters,
      callback: callbackName,
      t: String(Date.now()),
    });
    script.src = `${backupEndpoint}?${query.toString()}`;
    document.head.append(script);
  });
}

function getBackupReceipt(backupId) {
  return getGoogleJsonp({ action: 'status', backupId })
    .then((result) => {
      if (result.error) throw new Error(result.error);
      return result.found === true;
    });
}

async function backupProjectToGoogle(project) {
  const backupId = `${project.id}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  await fetch(backupEndpoint, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'backupProject', backupId, projects: [project] }),
  });

  const deadline = Date.now() + 15000;
  let statusError = null;
  try {
    while (Date.now() < deadline) {
      if (await getBackupReceipt(backupId)) return;
      await new Promise((resolve) => window.setTimeout(resolve, 800));
    }
  } catch (error) {
    statusError = error;
  }

  try {
    const result = await getGoogleJsonp({ action: 'projects' });
    if (Array.isArray(result.projects) && result.projects.some((item) => item.id === project.id)) {
      return;
    }
  } catch (error) {
    if (statusError) {
      throw new Error(`${statusError.message}; ตรวจรายการในชีตไม่ได้: ${error.message}`);
    }
    throw error;
  }

  if (statusError) throw statusError;
  throw new Error('Google Sheets ยังไม่พบผลงานที่ส่ง');
}

async function refreshCloudProjects(syncPending = false) {
  try {
    const result = await getGoogleJsonp({ action: 'projects' });
    if (!Array.isArray(result.projects)) {
      throw new Error('Web app ยังใช้ Code.gs เวอร์ชันเก่า กรุณา Deploy เวอร์ชันใหม่ของสคริปต์นี้');
    }
    cloudProjects = result.projects;
    render();

    if (syncPending) {
      const cloudIds = new Set(cloudProjects.map((project) => project.id));
      const pending = getUserProjects().filter((project) => !cloudIds.has(project.id));
      for (let index = 0; index < pending.length; index += 1) {
        showToast(`กำลังสำรองผลงานเดิม ${index + 1}/${pending.length}...`);
        await backupProjectToGoogle(pending[index]);
      }
      if (pending.length) {
        const updated = await getGoogleJsonp({ action: 'projects' });
        if (!Array.isArray(updated.projects)) {
          throw new Error('อ่านรายการผลงานหลังสำรองไม่สำเร็จ');
        }
        cloudProjects = updated.projects;
        render();
        showToast(`ซิงก์ผลงานเดิม ${pending.length} รายการแล้ว`);
      }
    }
    return true;
  } catch (error) {
    console.error('Google Sheets sync failed:', error);
    showToast(`ซิงก์กับ Google Sheets ไม่สำเร็จ: ${error.message}`);
    return false;
  }
}

async function backupAllProjects() {
  const projects = getUserProjects();
  if (projects.length === 0) {
    showToast('ยังไม่มีผลงานที่ผู้เรียนส่งให้สำรอง');
    return;
  }

  backupAllButton.disabled = true;
  const originalLabel = backupAllButton.textContent;
  let completed = 0;
  try {
    for (const project of projects) {
      showToast(`กำลังสำรองผลงาน ${completed + 1}/${projects.length}...`);
      await backupProjectToGoogle(project);
      completed += 1;
    }
    const refreshed = await refreshCloudProjects();
    showToast(refreshed
      ? `สำรองผลงาน ${completed} รายการไป Google Sheets แล้ว`
      : `สำรองข้อมูลแล้ว ${completed} รายการ แต่โหลดข้อมูลจากชีตกลับมาไม่สำเร็จ`);
  } catch (error) {
    console.error('Google Sheets backup failed:', error);
    showToast(`สำรองสำเร็จ ${completed}/${projects.length} รายการ · ${error.message}`);
  } finally {
    backupAllButton.disabled = false;
    backupAllButton.textContent = originalLabel;
  }
}

function closeDialog() {
  dialog.close();
  formError.textContent = '';
}

document.querySelectorAll('[data-open-form]').forEach((button) => {
  button.addEventListener('click', () => dialog.showModal());
});
document.querySelector('#closeDialog').addEventListener('click', closeDialog);
document.querySelector('#cancelDialog').addEventListener('click', closeDialog);
document.querySelector('#closeProjectDialog').addEventListener('click', () => projectDialog.close());
backupAllButton.addEventListener('click', backupAllProjects);
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeDialog();
});
projectDialog.addEventListener('click', (event) => {
  if (event.target === projectDialog) projectDialog.close();
});
projectDetailContent.addEventListener('click', (event) => {
  const button = event.target.closest('[data-delete-project]');
  if (button) deleteProject(button.dataset.deleteProject, button);
});
projectGrid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-view-project]');
  if (button) showProjectDetails(button.dataset.viewProject);
});

categoryGrid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  selectedCategory = button.dataset.category;
  render();
  document.querySelector('#showcase').scrollIntoView({ behavior: 'smooth' });
});

filterPills.addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  selectedCategory = button.dataset.filter;
  render();
});

searchInput.addEventListener('input', renderProjects);
sortSelect.addEventListener('change', renderProjects);
document.querySelector('#resetFilters').addEventListener('click', () => {
  selectedCategory = 'ทั้งหมด';
  searchInput.value = '';
  render();
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    event.preventDefault();
    searchInput.focus();
  }
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  fileName.textContent = file ? file.name : 'คลิกเพื่อเลือกรูปภาพ';
  formError.textContent = '';
});

document.querySelector('.file-drop').addEventListener('dragover', (event) => {
  event.preventDefault();
  event.currentTarget.style.borderColor = '#827af2';
});
document.querySelector('.file-drop').addEventListener('dragleave', (event) => {
  event.currentTarget.style.borderColor = '';
});
document.querySelector('.file-drop').addEventListener('drop', (event) => {
  event.preventDefault();
  event.currentTarget.style.borderColor = '';
  if (event.dataTransfer.files.length) {
    fileInput.files = event.dataTransfer.files;
    fileInput.dispatchEvent(new Event('change'));
  }
});

submitForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(submitForm);
  const image = fileInput.files[0];

  if (image && !['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) {
    formError.textContent = 'กรุณาเลือกรูปภาพ JPG, PNG หรือ WEBP';
    return;
  }
  if (image && image.size > 2 * 1024 * 1024) {
    formError.textContent = 'ขนาดรูปภาพต้องไม่เกิน 2 MB';
    return;
  }

  const rawLink = String(formData.get('link') || '').trim();
  const projectLink = rawLink ? getHttpUrl(rawLink) : '';
  if (projectLink === null) {
    formError.textContent = 'กรุณากรอกลิงก์ http:// หรือ https:// ให้ถูกต้อง';
    return;
  }

  const saveProject = (imageData) => {
    const colors = {
      'ผลงานวิชาชีพ': '#dcd9ff',
      'นวัตกรรมและสิ่งประดิษฐ์': '#d3f0dc',
      'โครงงานและงานวิจัย': '#ffebae',
      'สื่อดิจิทัลและการออกแบบ': '#e8d9ff',
      'กิจกรรมและจิตอาสา': '#ffd7e2',
    };
    const project = {
      id: `user-${Date.now()}`,
      title: formData.get('title').trim(),
      author: formData.get('author').trim(),
      school: formData.get('school').trim(),
      category: formData.get('category'),
      description: formData.get('description').trim(),
      link: projectLink,
      image: imageData || '',
      emoji: '✨',
      cover: colors[formData.get('category')] || '#eeedff',
      date: new Date().toISOString().slice(0, 10),
    };

    const savedProjects = getUserProjects();
    if (!saveUserProjects([project, ...savedProjects])) {
      const submitButton = submitForm.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      formError.textContent = 'พื้นที่จัดเก็บเบราว์เซอร์เต็ม กำลังบันทึกผลงานไปยัง Google Sheets โดยตรง...';
      backupProjectToGoogle(project)
        .then(async () => {
          const refreshed = await refreshCloudProjects();
          submitForm.reset();
          fileName.textContent = 'คลิกเพื่อเลือกรูปภาพ';
          closeDialog();
          selectedCategory = 'ทั้งหมด';
          searchInput.value = '';
          sortSelect.value = 'newest';
          if (refreshed) {
            showToast('พื้นที่เบราว์เซอร์เต็ม แต่บันทึกผลงานไป Google Sheets แล้ว');
          } else {
            showToast('บันทึกลง Google Sheets แล้ว แต่โหลดรายการกลับมาไม่สำเร็จ');
          }
          document.querySelector('#showcase').scrollIntoView({ behavior: 'smooth' });
        })
        .catch((error) => {
          console.error('Direct Google Sheets backup failed:', error);
          formError.textContent = `พื้นที่จัดเก็บเบราว์เซอร์เต็ม และบันทึก Google Sheets ไม่สำเร็จ: ${error.message}`;
          showToast('ยังบันทึกไม่ได้ กรุณาตรวจการเชื่อมต่อแล้วลองอีกครั้ง');
        })
        .finally(() => {
          submitButton.disabled = false;
        });
      return;
    }

    submitForm.reset();
    fileName.textContent = 'คลิกเพื่อเลือกรูปภาพ';
    closeDialog();
    selectedCategory = 'ทั้งหมด';
    searchInput.value = '';
    sortSelect.value = 'newest';
    render();
    showToast('ฝากผลงานเรียบร้อยแล้ว ขอบคุณที่แบ่งปันนะ!');
    document.querySelector('#showcase').scrollIntoView({ behavior: 'smooth' });
    backupProjectToGoogle(project)
      .then(async () => {
        const refreshed = await refreshCloudProjects();
        showToast(refreshed
          ? 'บันทึกและซิงก์ผลงานกับ Google Sheets แล้ว'
          : 'สำรองข้อมูลลงชีตแล้ว แต่โหลดรายการจากชีตกลับมาไม่สำเร็จ');
      })
      .catch((error) => {
        console.error('Google Sheets backup failed:', error);
        showToast(`บันทึกในเครื่องแล้ว แต่สำรองไม่สำเร็จ: ${error.message}`);
      });
  };

  if (!image) {
    saveProject('');
    return;
  }

  const reader = new FileReader();
  reader.addEventListener('load', () => saveProject(reader.result));
  reader.addEventListener('error', () => {
    formError.textContent = 'อ่านไฟล์รูปภาพไม่สำเร็จ กรุณาลองอีกครั้ง';
  });
  reader.readAsDataURL(image);
});

render();
refreshCloudProjects(true);
