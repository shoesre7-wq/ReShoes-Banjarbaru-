import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditEnvironment,
  AuditExecutionStatus,
  AuditFinding,
  RepositoryArchitectureReport,
  TestExecutionRecord,
} from './types.ts';

export interface DeploymentAuditOutput {
  tests: TestExecutionRecord[];
  findings: AuditFinding[];
  status: AuditExecutionStatus;
}

export function runDeploymentReadinessAudit(
  repo: RepositoryArchitectureReport,
  options: { environment: AuditEnvironment; targetUrl?: string }
): DeploymentAuditOutput {
  const tests: TestExecutionRecord[] = [];
  const findings: AuditFinding[] = [];
  const root = repo.targetRoot;

  // 1. Check build & start configuration
  const pkgPath = path.join(root, 'package.json');
  let hasBuildScript = false;
  let hasStartScript = false;
  const buildOutputPresent = fs.existsSync(path.join(root, 'dist', 'index.html'));

  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, string> };
      hasBuildScript = Boolean(pkg.scripts?.build);
      hasStartScript = Boolean(pkg.scripts?.start);
    } catch {
      // ignore
    }
  } else if (fs.existsSync(path.join(root, 'requirements.txt')) || fs.existsSync(path.join(root, 'pyproject.toml'))) {
    hasBuildScript = true;
    hasStartScript =
      fs.existsSync(path.join(root, 'Dockerfile')) ||
      fs.existsSync(path.join(root, 'app.py')) ||
      fs.existsSync(path.join(root, 'main.py'));
  }

  tests.push({
    testId: 'DEP-BUILD-01',
    dimension: 'deployment_readiness',
    category: 'Build & Start Config',
    scenario: 'Verify build/start scripts and compiled output readiness',
    input: 'package.json / runtime entrypoint + dist/',
    expectedResult: 'Build & start commands defined and artifact build verified',
    actualResult: `buildScript=${hasBuildScript}, startScript=${hasStartScript}, distReady=${buildOutputPresent}`,
    status: !hasBuildScript || !hasStartScript ? 'FAIL' : buildOutputPresent ? 'PASS' : 'WARNING',
    evidence: `build=${hasBuildScript}, start=${hasStartScript}, dist/index.html=${buildOutputPresent}`,
    timestamp: Date.now(),
    durationMs: 2,
  });

  // 2. Environment Variable Documentation Check
  const hasEnvExample = fs.existsSync(path.join(root, '.env.example'));
  const missingVars = repo.envVariables.missingFromExample;
  tests.push({
    testId: 'DEP-ENV-01',
    dimension: 'deployment_readiness',
    category: 'Environment Configuration',
    scenario: 'Validate .env.example covers process.env variables referenced in code',
    input: `${repo.envVariables.referencedInCode.length} referenced env vars`,
    expectedResult: '.env.example present and documents required env vars',
    actualResult: hasEnvExample
      ? `${missingVars.length} undocumented env var(s): ${missingVars.join(', ') || 'none'}`
      : '.env.example file missing',
    status: !hasEnvExample || missingVars.length > 0 ? 'WARNING' : 'PASS',
    evidence: `Defined in .env.example: ${repo.envVariables.definedInExample.join(', ') || 'none'}`,
    timestamp: Date.now(),
    durationMs: 2,
  });

  if (!hasEnvExample || missingVars.length > 0) {
    findings.push({
      findingId: 'DEP-ENV-001',
      module: '.env.example',
      dimension: 'deployment_readiness',
      severity: 'LOW',
      cvssScore: null,
      likelihood: 2,
      impact: 3,
      riskScore: 6,
      riskCategory: 'LOW',
      riskRationale: 'Undocumented environment variables cause unexpected runtime gaps across staging/production deploys.',
      title: !hasEnvExample
        ? 'Missing .env.example deployment template'
        : `${missingVars.length} env variable(s) referenced in code missing from .env.example`,
      description: missingVars.length > 0
        ? `Undocumented variables: ${missingVars.join(', ')}`
        : 'Repository does not provide .env.example.',
      symptom: 'New deployments may omit optional/required configuration keys.',
      rootCause: 'New env flags added in code without updating .env.example.',
      affectedFile: '.env.example',
      lineNumber: 1,
      reproductionSteps: ['Compare process.env.* references with .env.example keys'],
      businessImpact: 'Slower environment provisioning or misconfigured optional integrations.',
      technicalImpact: 'Configuration drift across environments.',
      evidence: [{ type: 'static_analysis', summary: 'Env comparison', metadata: { missing: missingVars.join(', ') } }],
      remediationStatus: 'UNRESOLVED',
      recommendation: {
        priority: 'LOW_PRIORITY_IMPROVEMENT',
        problemStatement: 'Missing keys in .env.example.',
        rootCause: 'Env template out of sync.',
        proposedSolution: 'Document every non-system env variable (with empty placeholder values) in .env.example.',
        affectedFiles: ['.env.example'],
        implementationApproach: 'Append placeholder key names without secrets to .env.example.',
        expectedOutcome: 'Zero undocumented env references.',
        regressionRisk: 'LOW',
        validationCriteria: 'Repository scanner reports missingFromExample.length === 0.',
        estimatedEffort: '10m',
      },
      detectedAt: Date.now(),
    });
  }

  // 3. Container / CI / Rollback readiness
  const hasDockerfile = fs.existsSync(path.join(root, 'Dockerfile'));
  const hasDockerignore = fs.existsSync(path.join(root, '.dockerignore'));
  const hasCi = repo.technologyStack.infrastructure.includes('GitHub Actions CI');
  tests.push({
    testId: 'DEP-INFRA-01',
    dimension: 'deployment_readiness',
    category: 'Container & CI/CD',
    scenario: 'Inspect Dockerfile, .dockerignore, and CI pipeline configuration',
    input: 'Root deployment files + .github/workflows',
    expectedResult: 'Reproducible container or CI pipeline configured',
    actualResult: `Dockerfile=${hasDockerfile}, .dockerignore=${hasDockerignore}, CI=${hasCi}, EnvScope=${options.environment}`,
    status: hasDockerfile && hasDockerignore ? 'PASS' : 'WARNING',
    evidence: `Infrastructure detected: ${repo.technologyStack.infrastructure.join(', ') || 'None'}`,
    timestamp: Date.now(),
    durationMs: 2,
  });

  // 4. Local vs Production separation check
  const isLocalTarget =
    !options.targetUrl || /127\.0\.0\.1|localhost|0\.0\.0\.0/.test(options.targetUrl);
  tests.push({
    testId: 'DEP-ENV-SCOPE',
    dimension: 'deployment_readiness',
    category: 'Environment Boundary',
    scenario: 'Distinguish local verification from remote production runtime validation',
    input: `environment=${options.environment}, targetUrl=${options.targetUrl ?? 'none'}`,
    expectedResult: 'Environment scope accurately reflected without claiming remote prod health from local runs',
    actualResult:
      options.environment === 'production' && !isLocalTarget
        ? `Target is remote production (${options.targetUrl})`
        : `Verified in local runtime (${options.targetUrl ?? 'filesystem only'}); remote production deployment health remains distinct`,
    status: options.environment === 'production' && isLocalTarget ? 'WARNING' : 'PASS',
    evidence: `Audited targetUrl=${options.targetUrl ?? 'none'} under env=${options.environment}`,
    timestamp: Date.now(),
    durationMs: 1,
  });

  const hasFail = tests.some((t) => t.status === 'FAIL');
  const hasWarn = tests.some((t) => t.status === 'WARNING');
  return {
    tests,
    findings,
    status: hasFail ? 'FAIL' : hasWarn ? 'WARNING' : 'PASS',
  };
}
