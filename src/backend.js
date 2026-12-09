const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'wbw-access-token';
let loginCallbackPromise = null;

const FONT_ALIASES = {
  '바탕': 'Batang',
  '맑은 고딕': 'Malgun Gothic',
  '프리텐다드': 'Pretendard',
  '본명조': 'Noto Serif KR',
  '본고딕': 'Noto Sans KR',
  '나눔명조': 'Nanum Myeongjo',
  '나눔고딕': 'Nanum Gothic',
  '고운바탕': 'Gowun Batang',
  '고운돋움': 'Gowun Dodum',
  serif: 'Noto Serif KR',
};

function getAccessToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

function setAccessToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    throw new Error('로그인 정보를 이 브라우저에 저장할 수 없어요.');
  }
}

function isPublicShareRequest(path) {
  return path.startsWith('/api/public/shares/');
}

function isSharePage() {
  return /\/(?:s|share)\/[^/]+\/?$/.test(window.location.pathname);
}

function redirectToLogin() {
  if (isSharePage()) return;
  window.location.assign(import.meta.env.BASE_URL || '/');
}

async function readError(response) {
  let payload;
  try { payload = await response.json(); } catch { payload = null; }
  const error = new Error(payload?.message || '요청에 실패했어요. (' + response.status + ')');
  error.status = response.status;
  error.code = payload?.code;
  return error;
}

export function completeLoginFromHash() {
  if (loginCallbackPromise) return loginCallbackPromise;
  loginCallbackPromise = (async () => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const code = params.get('login_code');
    const reason = params.get('login_error');
    if (!code && !reason) return { handled: false };

    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    if (reason) {
      setAccessToken(null);
      return { handled: true, error: reason };
    }

    try {
      const response = await fetch(API_BASE + '/api/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) throw await readError(response);
      const payload = await response.json();
      const token = typeof payload === 'string'
        ? payload
        : payload?.accessToken || payload?.access_token || payload?.token;
      if (!token) throw new Error('서버가 로그인 토큰을 보내지 않았어요.');
      setAccessToken(token);
      return { handled: true };
    } catch (error) {
      setAccessToken(null);
      throw error;
    }
  })();
  return loginCallbackPromise;
}

async function api(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getAccessToken();
  if (token && !isPublicShareRequest(path)) headers.set('Authorization', 'Bearer ' + token);

  const response = await fetch(API_BASE + path, {
    ...options,
    method,
    headers,
  });
  if (!response.ok) {
    const error = await readError(response);
    if (response.status === 401 && !isPublicShareRequest(path)) {
      setAccessToken(null);
      redirectToLogin();
    }
    throw error;
  }
  if (response.status === 204) return null;
  return (response.headers.get('content-type') || '').includes('application/json')
    ? response.json()
    : response;
}

export function request(path, options) {
  return api(path, options);
}

export async function getCurrentUser() {
  if (!getAccessToken()) return null;
  try { return await api('/api/me'); }
  catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function startGoogleLogin() {
  window.location.href = API_BASE + '/oauth2/authorization/google';
}

export function signOut() {
  setAccessToken(null);
}
export async function getFolders() {
  return api('/api/folders');
}

export async function createFolder(name) {
  return api('/api/folders', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function updateFolder(id, changes) {
  return api(`/api/folders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  });
}

export async function removeFolder(id) {
  return api(`/api/folders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function getDocuments(params = {}) {
  const query = new URLSearchParams({
    page: '0',
    size: '100',
    sort: 'updatedAt',
    direction: 'desc',
    ...params,
  });

  return api(`/api/documents?${query}`);
}

export async function getDocument(id) {
  return api(`/api/documents/${encodeURIComponent(id)}`);
}

export async function createDocument(payload) {
  return api('/api/documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateDocument(id, payload) {
  return api(`/api/documents/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function moveDocument(id, folderId) {
  return api(`/api/documents/${encodeURIComponent(id)}/folder`, {
    method: 'PATCH',
    body: JSON.stringify({ folderId }),
  });
}

export async function deleteDocument(id) {
  return api(`/api/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function getSettings() {
  return api('/api/settings');
}

export async function updateSettings(settings) {
  return api('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function getFonts() {
  const fonts = await api('/api/fonts');

  if (!Array.isArray(fonts)) {
    throw new Error('서버에서 받은 글꼴 목록 형식이 올바르지 않아요.');
  }

  return fonts.map(font => ({
    ...font,
    pdfFontStack:
      Array.isArray(font.pdfFontStack) && font.pdfFontStack.length
        ? font.pdfFontStack
        : [font.pdfFont || font.family].filter(Boolean),
  }));
}

// 서버 글꼴 목록에서 선택한 글꼴의 PDF 글꼴 스택을 찾는다.
// - 원래 이름과 별칭 이름을 모두 조회한다.
// - 못 찾으면 빈 배열을 돌려준다. (예전처럼 [family]를 돌려주면 호출한 쪽의
//   로컬 대체 글꼴 경로가 실행되지 않아 한글이 엉뚱한 글꼴로 나온다.)
export function getPdfFontStack(fonts, selectedFamily) {
  const candidates = [selectedFamily, FONT_ALIASES[selectedFamily]].filter(Boolean);
  const font = (fonts || []).find(item => candidates.includes(item.family));

  if (font?.pdfFontStack?.length) return font.pdfFontStack;
  if (font?.pdfFont) return [font.pdfFont];
  return [];
}

export async function getShares(documentId) {
  return api(`/api/documents/${encodeURIComponent(documentId)}/shares`);
}

export async function createShare(documentId, payload) {
  return api(`/api/documents/${encodeURIComponent(documentId)}/shares`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateShare(shareId, payload) {
  return api(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteShare(shareId) {
  return api(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: 'DELETE',
  });
}

export async function getPublicShare(token) {
  return api(`/api/public/shares/${encodeURIComponent(token)}`);
}

export async function verifyPublicShare(token, password) {
  return api(`/api/public/shares/${encodeURIComponent(token)}/verify`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function downloadDocumentPdf(id, options) {
  const response = await api(
    '/api/documents/' + encodeURIComponent(id) + '/pdf',
    { method: 'POST', body: JSON.stringify(options) }
  );
  return response.blob();
}