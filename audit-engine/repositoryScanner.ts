import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DependencyGraphEdge,
  RepositoryArchitectureReport,
  RepositoryModuleEntry,
  RouteEndpointMapping,
} from './types.ts';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '__pycache__',
  '.venv',
  'venv',
  'coverage',
  '.gradle',
  '.idea',
  '.cxx',
  'captures',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.sql',
  '.json',
  '.html',
  '.css',
  '.scss',
  '.md',
  '.yml',
  '.yaml',
  '.toml',
  '.sh',
  '.kt',
  '.java',
  '.xml',
  '.rules',
  '.example',
]);

function detectLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath);
  if (ext === '.ts' || ext === '.tsx') return 'TypeScript';
  if (ext === '.js' || ext === '.jsx' || ext === '.mjs' || ext === '.cjs') return 'JavaScript';
  if (ext === '.py') return 'Python';
  if (ext === '.sql') return 'SQL';
  if (ext === '.html') return 'HTML';
  if (ext === '.css' || ext === '.scss') return 'CSS';
  if (ext === '.json') return 'JSON';
  if (ext === '.kt') return 'Kotlin';
  if (ext === '.java') return 'Java';
  if (ext === '.yml' || ext === '.yaml') return 'YAML';
  if (base === 'Dockerfile') return 'Docker';
  if (ext === '.rules') return 'Firestore Rules';
  if (ext === '.md') return 'Markdown';
  return ext ? ext.slice(1).toUpperCase() : 'Other';
}

function classifyModuleCategory(relPath: string): RepositoryModuleEntry['category'] {
  const norm = relPath.replace(/\\/g, '/');
  if (norm.startsWith('audit-engine/')) return 'audit_engine';
  if (norm.startsWith('tests/') || /\.(test|spec)\.(ts|tsx|js|jsx|py)$/i.test(norm)) return 'test';
  if (norm.startsWith('android/') || norm.startsWith('ios/')) return 'mobile';
  if (norm.startsWith('supabase/') || norm.endsWith('.sql') || norm.endsWith('firestore.rules')) return 'database';
  if (norm.startsWith('docs/') || norm.endsWith('.md')) return 'docs';
  if (
    norm.startsWith('public/') ||
    /\.(png|jpe?g|webp|svg|ico|woff2?|ttf|mp3|wav)$/i.test(norm)
  ) {
    return 'asset';
  }
  if (
    norm.startsWith('server/') ||
    norm === 'server.ts' ||
    norm === 'server.js' ||
    norm === 'app.py' ||
    norm === 'main.py' ||
    norm.startsWith('api/') ||
    norm.startsWith('backend/')
  ) {
    return 'backend';
  }
  if (norm.startsWith('src/') || norm.startsWith('app/') || norm.startsWith('pages/') || norm === 'index.html') {
    return 'frontend';
  }
  if (
    /^(package\.json|tsconfig\.json|vite\.config|eslint\.config|Dockerfile|pyproject\.toml|requirements\.txt|\.env\.example|firebase.*\.json|metadata\.json)/i.test(
      path.basename(norm)
    )
  ) {
    return 'config';
  }
  return 'other';
}

function walkRepository(rootDir: string): string[] {
  const results: string[] = [];
  const stack: string[] = [rootDir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith('.') && entry.name !== '.env.example' && entry.name !== '.github' && entry.name !== '.dockerignore') {
        continue;
      }
      const fullPath = path.join(current, entry.name);
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      if (
        rel.startsWith('audit-engine/data/') ||
        rel.startsWith('audit-engine/artifacts/') ||
        rel.startsWith('backups/') ||
        rel.startsWith('android/app/src/main/assets/') ||
        rel.startsWith('public/assets/aistudio/')
      ) {
        continue;
      }
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        results.push(fullPath);
      }
    }
  }
  return results.sort();
}

function extractImportSpecifiers(content: string, ext: string): string[] {
  const specs = new Set<string>();
  if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(ext)) {
    const esmRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    const dynRegex = /(?:import|require)\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = esmRegex.exec(content)) !== null) specs.add(m[1]);
    while ((m = dynRegex.exec(content)) !== null) specs.add(m[1]);
  } else if (ext === '.py') {
    const pyFrom = /^\s*from\s+([.\w]+)\s+import\s+/gm;
    const pyImp = /^\s*import\s+([\w.,\s]+)/gm;
    let m: RegExpExecArray | null;
    while ((m = pyFrom.exec(content)) !== null) specs.add(m[1]);
    while ((m = pyImp.exec(content)) !== null) {
      for (const part of m[1].split(',')) {
        const clean = part.trim().split(/\s+/)[0];
        if (clean) specs.add(clean);
      }
    }
  }
  return [...specs];
}

function resolveLocalImport(fromRel: string, specifier: string, allFilesSet: Set<string>): string | null {
  if (!specifier.startsWith('.')) return null;
  const fromDir = path.posix.dirname(fromRel.replace(/\\/g, '/'));
  const base = path.posix.normalize(path.posix.join(fromDir, specifier));
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.css`,
    `${base}.json`,
    `${base}.py`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/__init__.py`,
  ];
  for (const cand of candidates) {
    if (allFilesSet.has(cand)) return cand;
  }
  return null;
}

function detectCycles(adjacency: Map<string, string[]>): string[][] {
  const visited = new Set<string>();
  const stack = new Set<string>();
  const pathStack: string[] = [];
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  const dfs = (node: string) => {
    if (cycles.length >= 10) return;
    visited.add(node);
    stack.add(node);
    pathStack.push(node);

    const neighbors = adjacency.get(node) ?? [];
    for (const next of neighbors) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (stack.has(next)) {
        const idx = pathStack.indexOf(next);
        if (idx >= 0) {
          const cycle = [...pathStack.slice(idx), next];
          const sig = [...cycle].sort().join('->');
          if (!seenSignatures.has(sig)) {
            seenSignatures.add(sig);
            cycles.push(cycle);
          }
        }
      }
    }

    pathStack.pop();
    stack.delete(node);
  };

  for (const node of adjacency.keys()) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }
  return cycles;
}

function extractRoutes(relPath: string, content: string): RouteEndpointMapping[] {
  const routes: RouteEndpointMapping[] = [];
  const lines = content.split(/\r?\n/);
  const ext = path.extname(relPath).toLowerCase();

  lines.forEach((lineText, idx) => {
    const lineNum = idx + 1;
    if (ext === '.py') {
      const pyRoute = /@(?:app|router|bp)\.(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)['"]/i.exec(lineText);
      if (pyRoute) {
        routes.push({
          method: pyRoute[1].toUpperCase() === 'ROUTE' ? 'ANY' : pyRoute[1].toUpperCase(),
          path: pyRoute[2],
          file: relPath,
          line: lineNum,
          framework: 'Python Web',
          authenticatedHint: /Depends|login_required|auth/i.test(lineText),
        });
      }
    } else {
      const expressMatch = /\b(?:app|router)\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`]+)['"`]/i.exec(lineText);
      if (expressMatch) {
        const hasAuth = /requireAuth|authenticate|verifyToken|jwt|authMiddleware/i.test(lineText);
        routes.push({
          method: expressMatch[1].toUpperCase(),
          path: expressMatch[2],
          file: relPath,
          line: lineNum,
          framework: 'Express',
          authenticatedHint: hasAuth,
        });
      }
    }
  });

  // Next.js App Router API routes
  const norm = relPath.replace(/\\/g, '/');
  if (/(?:^|\/)app\/api\/.*\/route\.(ts|js)$/i.test(norm)) {
    const exportedMethods = content.match(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)/g) ?? [];
    for (const m of exportedMethods) {
      const method = m.split(/\s+/).pop() ?? 'GET';
      const apiPath = '/' + norm.replace(/^.*app\//, '').replace(/\/route\.(ts|js)$/, '');
      routes.push({
        method,
        path: apiPath,
        file: relPath,
        line: 1,
        framework: 'Next.js App Router',
        authenticatedHint: /getSession|auth\(|getServerSession/i.test(content),
      });
    }
  }

  return routes;
}

export function scanRepository(targetRoot: string): RepositoryArchitectureReport {
  const absRoot = path.resolve(targetRoot);
  const fullFiles = walkRepository(absRoot);
  const relFiles = fullFiles.map((f) => path.relative(absRoot, f).replace(/\\/g, '/'));
  const relFilesSet = new Set(relFiles);

  let totalLines = 0;
  let totalBytes = 0;

  const languagesSet = new Set<string>();
  const frontendSet = new Set<string>();
  const backendSet = new Set<string>();
  const stylingSet = new Set<string>();
  const databasesSet = new Set<string>();
  const apiProtocolsSet = new Set<string>();
  const infraSet = new Set<string>();
  const testingSet = new Set<string>();
  const packageManagersSet = new Set<string>();

  const envReferenced = new Set<string>();
  const envInExample = new Set<string>();
  const routes: RouteEndpointMapping[] = [];
  const databaseArtifacts: RepositoryArchitectureReport['databaseArtifacts'] = [];
  const brokenImports: RepositoryArchitectureReport['dependencyAnalysis']['brokenImports'] = [];
  const importedPackageNames = new Set<string>();
  const basenameMap = new Map<string, string[]>();
  const contentHashMap = new Map<string, string[]>();

  const modulesMap = new Map<string, RepositoryModuleEntry>();
  const fileContentsCache = new Map<string, string>();

  for (let i = 0; i < fullFiles.length; i++) {
    const full = fullFiles[i];
    const rel = relFiles[i];
    const stat = fs.statSync(full);
    totalBytes += stat.size;

    const ext = path.extname(rel).toLowerCase();
    const base = path.basename(rel);
    const language = detectLanguage(rel);

    if (
      ['TypeScript', 'JavaScript', 'Python', 'SQL', 'HTML', 'CSS', 'Kotlin', 'Java'].includes(language) &&
      classifyModuleCategory(rel) !== 'asset'
    ) {
      languagesSet.add(language);
    }

    const baseList = basenameMap.get(base) ?? [];
    baseList.push(rel);
    basenameMap.set(base, baseList);

    let lines = 0;
    let imports: string[] = [];

    if ((TEXT_EXTENSIONS.has(ext) || base === 'Dockerfile') && stat.size <= 1_500_000) {
      try {
        const text = fs.readFileSync(full, 'utf8');
        fileContentsCache.set(rel, text);
        lines = text.split(/\r?\n/).length;
        totalLines += lines;
        imports = extractImportSpecifiers(text, ext);

        if (stat.size > 128 && classifyModuleCategory(rel) !== 'docs') {
          const hash = crypto.createHash('sha1').update(text).digest('hex');
          const dupList = contentHashMap.get(hash) ?? [];
          dupList.push(rel);
          contentHashMap.set(hash, dupList);
        }

        // Extract env refs (never values!)
        const envRegex = /(?:process\.env\.|import\.meta\.env\.|os\.(?:environ|getenv)\(?\[?['"]?)([A-Z][A-Z0-9_]{2,})/g;
        let em: RegExpExecArray | null;
        while ((em = envRegex.exec(text)) !== null) {
          envReferenced.add(em[1]);
        }

        // Package imports tracking
        for (const spec of imports) {
          if (!spec.startsWith('.') && !spec.startsWith('node:') && !spec.startsWith('/')) {
            const pkgName = spec.startsWith('@')
              ? spec.split('/').slice(0, 2).join('/')
              : spec.split('/')[0];
            importedPackageNames.add(pkgName);
          }
        }

        if (base === '.env.example') {
          for (const line of text.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx > 0) {
              envInExample.add(trimmed.slice(0, eqIdx).trim());
            }
          }
        }

        if (['.ts', '.tsx', '.js', '.jsx', '.py'].includes(ext) && !rel.startsWith('audit-engine/')) {
          routes.push(...extractRoutes(rel, text));
        }

        if (text.includes('WebSocketServer') || text.includes('new WebSocket(')) {
          apiProtocolsSet.add('WebSocket');
        }
        if (/graphql|apollo|type-graphql/i.test(text)) {
          apiProtocolsSet.add('GraphQL');
        }
        if (/node:sqlite|DatabaseSync|better-sqlite3|sqlite3/i.test(text)) {
          databasesSet.add('SQLite');
        }
        if (/supabase/i.test(rel) || /@supabase\/supabase-js/i.test(text)) {
          databasesSet.add('Supabase / PostgreSQL');
        }
        if (/firebase\/firestore|firestoreDatabaseId/i.test(text)) {
          databasesSet.add('Firebase Firestore');
        }
      } catch {
        // Ignore unreadable text file
      }
    }

    if (rel.endsWith('.sql')) {
      databasesSet.add('PostgreSQL / SQL');
      databaseArtifacts.push({
        engine: 'SQL Migration',
        file: rel,
        details: `${lines} lines SQL migration`,
      });
    } else if (base === 'firestore.rules') {
      databasesSet.add('Firebase Firestore');
      databaseArtifacts.push({
        engine: 'Firestore Rules',
        file: rel,
        details: 'Firestore security rules',
      });
    } else if (/queueEngine\.(ts|js)$/.test(base) && fileContentsCache.get(rel)?.includes('DatabaseSync')) {
      databaseArtifacts.push({
        engine: 'Node SQLite (WAL)',
        file: rel,
        details: 'Embedded SQLite database engine',
      });
    }

    if (base === 'Dockerfile' || base === 'docker-compose.yml') infraSet.add('Docker');
    if (base === 'vercel.json') infraSet.add('Vercel');
    if (rel.startsWith('.github/workflows/')) infraSet.add('GitHub Actions CI');
    if (rel.startsWith('android/')) infraSet.add('Android WebView Shell');
    if (base === 'bun.lock') packageManagersSet.add('bun');
    if (base === 'package-lock.json') packageManagersSet.add('npm');
    if (base === 'pnpm-lock.yaml') packageManagersSet.add('pnpm');
    if (base === 'requirements.txt' || base === 'pyproject.toml') packageManagersSet.add('pip / Python');

    modulesMap.set(rel, {
      path: rel,
      category: classifyModuleCategory(rel),
      language,
      bytes: stat.size,
      lines,
      imports,
      importedBy: [],
    });
  }

  // Inspect package.json if present
  let declaredDeps: string[] = [];
  let declaredDevDeps: string[] = [];
  const pkgPath = path.join(absRoot, 'package.json');
  if (fs.existsSync(pkgPath)) {
    packageManagersSet.add('npm');
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };
      declaredDeps = Object.keys(pkg.dependencies ?? {});
      declaredDevDeps = Object.keys(pkg.devDependencies ?? {});
      const allDeclared = new Set([...declaredDeps, ...declaredDevDeps]);

      if (allDeclared.has('react')) frontendSet.add('React');
      if (allDeclared.has('next')) frontendSet.add('Next.js');
      if (allDeclared.has('vue')) frontendSet.add('Vue.js');
      if (allDeclared.has('@angular/core')) frontendSet.add('Angular');
      if (allDeclared.has('vite')) frontendSet.add('Vite');
      if (allDeclared.has('express')) backendSet.add('Express.js');
      if (allDeclared.has('@nestjs/core')) backendSet.add('NestJS');
      if (allDeclared.has('tailwindcss') || allDeclared.has('@tailwindcss/vite')) stylingSet.add('Tailwind CSS');
      if (allDeclared.has('bootstrap')) stylingSet.add('Bootstrap');
      if (allDeclared.has('pg') || allDeclared.has('@electric-sql/pglite')) databasesSet.add('PostgreSQL');
      if (allDeclared.has('mysql2')) databasesSet.add('MySQL');
      if (allDeclared.has('mongoose') || allDeclared.has('mongodb')) databasesSet.add('MongoDB');
      if (allDeclared.has('firebase')) databasesSet.add('Firebase');
      if (allDeclared.has('vitest')) testingSet.add('Vitest');
      if (allDeclared.has('jest')) testingSet.add('Jest');
      if (allDeclared.has('eslint')) testingSet.add('ESLint');
      if (allDeclared.has('typescript')) testingSet.add('TypeScript Compiler');
      if (pkg.scripts?.test?.includes('--test')) testingSet.add('Node Test Runner (tsx --test)');
      if (backendSet.size > 0 || routes.length > 0) apiProtocolsSet.add('REST API');
    } catch {
      // Ignore malformed package.json
    }
  }

  // Inspect Python manifests if present
  for (const pyManifest of ['requirements.txt', 'pyproject.toml']) {
    const p = path.join(absRoot, pyManifest);
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, 'utf8').toLowerCase();
      if (content.includes('django')) backendSet.add('Django');
      if (content.includes('flask')) backendSet.add('Flask');
      if (content.includes('fastapi')) backendSet.add('FastAPI');
      if (content.includes('streamlit')) frontendSet.add('Streamlit');
      if (content.includes('pytest')) testingSet.add('Pytest');
      if (content.includes('ruff')) testingSet.add('Ruff');
    }
  }

  // Build local module dependency graph
  const adjacency = new Map<string, string[]>();
  const graphEdges: DependencyGraphEdge[] = [];

  for (const [rel, entry] of modulesMap.entries()) {
    const resolvedTargets: string[] = [];
    const content = fileContentsCache.get(rel) ?? '';
    const linesArr = content.split(/\r?\n/);

    for (const spec of entry.imports) {
      if (spec.startsWith('.')) {
        const target = resolveLocalImport(rel, spec, relFilesSet);
        if (target) {
          resolvedTargets.push(target);
          graphEdges.push({ from: rel, to: target });
          const targetEntry = modulesMap.get(target);
          if (targetEntry && !targetEntry.importedBy.includes(rel)) {
            targetEntry.importedBy.push(rel);
          }
        } else if (['.ts', '.tsx', '.js', '.jsx', '.mjs'].includes(path.extname(rel))) {
          // Verify exact line
          const lineIdx = linesArr.findIndex((l) => l.includes(spec));
          brokenImports.push({
            file: rel,
            specifier: spec,
            line: lineIdx >= 0 ? lineIdx + 1 : 1,
          });
        }
      }
    }
    adjacency.set(rel, resolvedTargets);
  }

  const circularDependencies = detectCycles(adjacency);

  // Entry points
  const entryPoints = relFiles.filter((f) =>
    [
      'index.html',
      'server.ts',
      'server.js',
      'src/main.tsx',
      'src/main.ts',
      'src/index.tsx',
      'src/App.tsx',
      'app.py',
      'main.py',
      'manage.py',
      'audit-engine/cli.ts',
    ].includes(f)
  );

  // Unused candidate files (only check app code inside src/ or server/ that aren't entry points, tests, or type declarations)
  const unusedCandidateFiles: string[] = [];
  for (const [rel, entry] of modulesMap.entries()) {
    if (
      (rel.startsWith('src/') || rel.startsWith('server/')) &&
      !entryPoints.includes(rel) &&
      !rel.endsWith('.d.ts') &&
      !rel.endsWith('.css') &&
      entry.importedBy.length === 0
    ) {
      // Check if referenced via string/dynamic import in scripts/package.json
      const isReferencedInEntry = entryPoints.some((ep) =>
        (fileContentsCache.get(ep) ?? '').includes(path.basename(rel, path.extname(rel)))
      );
      if (!isReferencedInEntry) {
        unusedCandidateFiles.push(rel);
      }
    }
  }

  const duplicateBasenames: { name: string; paths: string[] }[] = [];
  for (const [name, paths] of basenameMap.entries()) {
    if (paths.length > 1 && !['index.ts', 'index.tsx', 'index.js', 'README.md'].includes(name)) {
      duplicateBasenames.push({ name, paths });
    }
  }

  // Unused npm dependencies heuristic
  const buildOrCliTools = new Set([
    'typescript',
    'tsx',
    'vite',
    'eslint',
    'typescript-eslint',
    '@eslint/js',
    'tailwindcss',
    '@tailwindcss/vite',
    '@vitejs/plugin-react',
    'eslint-plugin-react-hooks',
    '@electric-sql/pglite',
  ]);
  const unusedDependencies = declaredDeps.filter((dep) => {
    if (dep.startsWith('@types/') || buildOrCliTools.has(dep)) return false;
    return !importedPackageNames.has(dep);
  });

  const missingDependencies = [...importedPackageNames].filter((pkg) => {
    if (declaredDeps.includes(pkg) || declaredDevDeps.includes(pkg)) return false;
    if (pkg.startsWith('@/') || pkg.startsWith('~')) return false;
    // Ignore Python stdlib when scanning Python files
    if (languagesSet.has('Python') && !languagesSet.has('TypeScript') && !languagesSet.has('JavaScript')) {
      return false;
    }
    // Check Node builtins
    const nodeBuiltins = new Set([
      'fs',
      'path',
      'http',
      'https',
      'crypto',
      'os',
      'url',
      'util',
      'zlib',
      'child_process',
      'stream',
      'events',
      'assert',
      'buffer',
      'net',
    ]);
    return !nodeBuiltins.has(pkg);
  });

  const envDefArr = [...envInExample].sort();
  const envRefArr = [...envReferenced].sort();
  const missingFromExample = envRefArr.filter(
    (v) =>
      !envInExample.has(v) &&
      !['NODE_ENV', 'PORT', 'NGINX_PORT', 'DEFAULT_APP_PORT', 'DEV', 'PROD', 'MODE', 'BASE_URL', 'SSR'].includes(v)
  );
  const unusedInExample = envDefArr.filter((v) => !envReferenced.has(v));

  const detectedAdapters: string[] = [];
  if (languagesSet.has('TypeScript') || languagesSet.has('JavaScript')) detectedAdapters.push('node-typescript-adapter');
  if (frontendSet.has('React')) detectedAdapters.push('react-spa-adapter');
  if (backendSet.has('Express.js')) detectedAdapters.push('express-rest-adapter');
  if (languagesSet.has('Python')) detectedAdapters.push('python-adapter');
  if (databasesSet.size > 0) detectedAdapters.push('database-integrity-adapter');
  if (infraSet.has('Android WebView Shell')) detectedAdapters.push('android-hybrid-adapter');

  return {
    targetRoot: absRoot,
    scannedAt: Date.now(),
    totalFiles: relFiles.length,
    totalLines,
    totalBytes,
    technologyStack: {
      primaryLanguages: [...languagesSet],
      frontendFrameworks: [...frontendSet],
      backendFrameworks: [...backendSet],
      stylingSystems: [...stylingSet],
      databases: [...databasesSet],
      apiProtocols: [...apiProtocolsSet],
      infrastructure: [...infraSet],
      testingTools: [...testingSet],
      packageManagers: [...packageManagersSet],
      detectedAdapters,
      monorepoOrHybrid: infraSet.has('Android WebView Shell') || (frontendSet.size > 0 && backendSet.size > 0),
    },
    entryPoints,
    modules: [...modulesMap.values()],
    routes,
    databaseArtifacts,
    envVariables: {
      definedInExample: envDefArr,
      referencedInCode: envRefArr,
      missingFromExample,
      unusedInExample,
    },
    dependencyAnalysis: {
      declaredDependencies: declaredDeps,
      declaredDevDependencies: declaredDevDeps,
      unusedDependencies,
      missingDependencies,
      brokenImports,
      circularDependencies,
      duplicateBasenames,
      unusedCandidateFiles,
    },
    dependencyGraph: {
      nodeCount: modulesMap.size,
      edgeCount: graphEdges.length,
      edges: graphEdges,
    },
  };
}
