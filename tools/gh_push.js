/* 在 git 的 TLS 不可用时，用 GitHub REST API 把本地提交推到远端。
   用法： node tools/gh_push.js [baseBranch]
   要求：已安装 gh 并登录（用 gh auth token 取令牌） */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = 'light-FY/fusheng-yiji';
const BASE = process.argv[2] || 'main';
const FROM = process.argv[3] || 'HEAD~1';

function sh(cmd) {
  return execSync(cmd, { encoding: 'utf8' }).trim();
}

async function api(token, method, url, body) {
  const r = await fetch('https://api.github.com' + url, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fusheng-yiji-push',
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${url} -> ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

(async () => {
  const token = sh('gh auth token');
  const localHead = sh('git rev-parse HEAD');
  const localTree = sh('git rev-parse "HEAD^{tree}"');

  // 远端当前 main
  const ref = await api(token, 'GET', `/repos/${REPO}/git/ref/heads/${BASE}`);
  const remoteSha = ref.object.sha;
  if (remoteSha === localHead) {
    console.log('已是最新，无需推送');
    return;
  }

  // 变更文件列表
  const status = sh(`git diff --name-status ${FROM} ${localHead}`)
    .split('\n').filter(Boolean).map(l => {
      const [st, ...rest] = l.split('\t');
      return { st, file: rest.join('\t') };
    });

  console.log(`本地 ${localHead.slice(0, 7)}  ->  远端 ${remoteSha.slice(0, 7)}，变更 ${status.length} 个文件`);

  const remoteCommit = await api(token, 'GET', `/repos/${REPO}/git/commits/${remoteSha}`);
  const entries = [];

  for (const { st, file } of status) {
    if (st === 'D') {
      entries.push({ path: file, mode: '100644', type: 'blob', sha: null });
      continue;
    }
    const abs = path.join(process.cwd(), file);
    const buf = fs.readFileSync(abs);
    const isBinary = buf.includes(0);
    const blob = await api(token, 'POST', `/repos/${REPO}/git/blobs`, {
      content: isBinary ? buf.toString('base64') : buf.toString('utf8'),
      encoding: isBinary ? 'base64' : 'utf8'
    });
    entries.push({ path: file, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const tree = await api(token, 'POST', `/repos/${REPO}/git/trees`, {
    base_tree: remoteCommit.tree.sha,
    tree: entries
  });

  if (tree.sha !== localTree) {
    console.log('注意：远端树与本地树不一致（可能有文件模式差异），继续提交');
  }

  const message = sh('git log -1 --pretty=%B');
  const authorName = sh('git log -1 --pretty=%an');
  const authorEmail = sh('git log -1 --pretty=%ae');
  const date = sh('git log -1 --pretty=%aI');

  const commit = await api(token, 'POST', `/repos/${REPO}/git/commits`, {
    message,
    tree: tree.sha,
    parents: [remoteSha],
    author: { name: authorName, email: authorEmail, date },
    committer: { name: authorName, email: authorEmail, date }
  });

  await api(token, 'PATCH', `/repos/${REPO}/git/refs/heads/${BASE}`, {
    sha: commit.sha,
    force: false
  });

  console.log('推送完成:', commit.sha);

  // 让本地 main 指向新提交，保持与远端一致
  sh(`git update-ref refs/heads/${BASE} ${commit.sha}`);
  console.log('本地 ref 已同步到', commit.sha.slice(0, 7));
})().catch(e => {
  console.error('推送失败:', e.message);
  process.exit(1);
});
