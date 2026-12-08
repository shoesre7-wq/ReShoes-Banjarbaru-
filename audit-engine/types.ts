export type AuditExecutionStatus =
  | 'PASS'
  | 'FAIL'
  | 'WARNING'
  | 'NOT_TESTED'
  | 'BLOCKED'
  | 'NOT_APPLICABLE';

export type AuditDimensionId =
  | 'functional_integrity'
  | 'security'
  | 'performance'
  | 'code_quality'
  | 'reliability'
  | 'accessibility'
  | 'compatibility'
  | 'deployment_readiness';

export type AuditEnvironment = 'local' | 'staging' | 'production';

export type RiskCategory = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type RemediationPriority =
  | 'CRITICAL_FIX'
  | 'HIGH_PRIORITY_FIX'
  | 'MEDIUM_PRIORITY_FIX'
  | 'LOW_PRIORITY_IMPROVEMENT'
  | 'ARCHITECTURAL_IMPROVEMENT';

export type AuditClassification =
  | 'Excellent'
  | 'Very Good'
  | 'Good'
  | 'Needs Improvement'
  | 'Poor'
  | 'Critical Condition'
  | 'Not Tested';

export type ProductionReadinessStatus = 'READY' | 'CONDITIONAL' | 'BLOCKED' | 'NOT_VERIFIED';

export interface DimensionWeightConfig {
  id: AuditDimensionId;
  label: string;
  weight: number; // 0..1 summing to 1.0
  description: string;
}

export const UWSAE_DIMENSION_WEIGHTS: DimensionWeightConfig[] = [
  {
    id: 'functional_integrity',
    label: 'Functional Integrity',
    weight: 0.25,
    description: 'Unit, integration, API, database, business logic, negative & state transition tests',
  },
  {
    id: 'security',
    label: 'Security',
    weight: 0.2,
    description: 'OWASP Top 10, access control, secrets, headers, injection, dependency CVEs',
  },
  {
    id: 'performance',
    label: 'Performance',
    weight: 0.15,
    description: 'Bundle sizes, Core Web Vitals, API latency percentiles, concurrency load tests',
  },
  {
    id: 'code_quality',
    label: 'Code Quality & Architecture',
    weight: 0.1,
    description: 'Type safety, lint diagnostics, dead code, circular dependencies, complexity',
  },
  {
    id: 'reliability',
    label: 'Reliability',
    weight: 0.1,
    description: 'Error recovery, health checks, timeout handling, malformed payload resilience',
  },
  {
    id: 'accessibility',
    label: 'Accessibility',
    weight: 0.08,
    description: 'WCAG 2.2 AA semantic HTML, ARIA labels, keyboard focus, contrast & zoom checks',
  },
  {
    id: 'compatibility',
    label: 'Compatibility',
    weight: 0.07,
    description: 'Multi-viewport responsive layout (320px–1920px), overflow, touch targets, browser checks',
  },
  {
    id: 'deployment_readiness',
    label: 'Deployment Readiness',
    weight: 0.05,
    description: 'Build pipeline, start command, env validation, container/CI configs, runtime readiness',
  },
];

export interface EvidenceItem {
  type:
    | 'source_location'
    | 'test_output'
    | 'http_response'
    | 'stack_trace'
    | 'screenshot'
    | 'performance_trace'
    | 'security_scan'
    | 'database_check'
    | 'static_analysis';
  summary: string;
  file?: string;
  line?: number;
  snippet?: string;
  artifactPath?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface RemediationRecommendation {
  priority: RemediationPriority;
  problemStatement: string;
  rootCause: string;
  proposedSolution: string;
  affectedFiles: string[];
  implementationApproach: string;
  expectedOutcome: string;
  regressionRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  validationCriteria: string;
  estimatedEffort: string;
}

export interface AuditFinding {
  findingId: string;
  module: string;
  dimension: AuditDimensionId;
  severity: RiskCategory;
  cvssScore: number | null;
  likelihood: 1 | 2 | 3 | 4 | 5;
  impact: 1 | 2 | 3 | 4 | 5;
  riskScore: number; // likelihood * impact
  riskCategory: RiskCategory;
  riskRationale: string;
  title: string;
  description: string;
  symptom: string;
  rootCause: string;
  affectedFile: string | null;
  lineNumber: number | null;
  reproductionSteps: string[];
  businessImpact: string;
  technicalImpact: string;
  evidence: EvidenceItem[];
  remediationStatus: 'UNRESOLVED' | 'RESOLVED';
  recommendation: RemediationRecommendation;
  detectedAt: number;
}

export interface TestExecutionRecord {
  testId: string;
  dimension: AuditDimensionId;
  category: string;
  scenario: string;
  input: string;
  expectedResult: string;
  actualResult: string;
  status: AuditExecutionStatus;
  errorDetails?: string;
  evidence: string;
  timestamp: number;
  durationMs: number;
}

export interface TechnologyStackReport {
  primaryLanguages: string[];
  frontendFrameworks: string[];
  backendFrameworks: string[];
  stylingSystems: string[];
  databases: string[];
  apiProtocols: string[];
  infrastructure: string[];
  testingTools: string[];
  packageManagers: string[];
  detectedAdapters: string[];
  monorepoOrHybrid: boolean;
}

export interface RepositoryModuleEntry {
  path: string;
  category:
    | 'frontend'
    | 'backend'
    | 'database'
    | 'test'
    | 'config'
    | 'docs'
    | 'asset'
    | 'audit_engine'
    | 'mobile'
    | 'other';
  language: string;
  bytes: number;
  lines: number;
  imports: string[];
  importedBy: string[];
}

export interface RouteEndpointMapping {
  method: string;
  path: string;
  file: string;
  line: number;
  framework: string;
  authenticatedHint: boolean;
}

export interface DependencyGraphEdge {
  from: string;
  to: string;
}

export interface RepositoryArchitectureReport {
  targetRoot: string;
  scannedAt: number;
  totalFiles: number;
  totalLines: number;
  totalBytes: number;
  technologyStack: TechnologyStackReport;
  entryPoints: string[];
  modules: RepositoryModuleEntry[];
  routes: RouteEndpointMapping[];
  databaseArtifacts: {
    engine: string;
    file: string;
    details: string;
  }[];
  envVariables: {
    definedInExample: string[];
    referencedInCode: string[];
    missingFromExample: string[];
    unusedInExample: string[];
  };
  dependencyAnalysis: {
    declaredDependencies: string[];
    declaredDevDependencies: string[];
    unusedDependencies: string[];
    missingDependencies: string[];
    brokenImports: { file: string; specifier: string; line: number }[];
    circularDependencies: string[][];
    duplicateBasenames: { name: string; paths: string[] }[];
    unusedCandidateFiles: string[];
  };
  dependencyGraph: {
    nodeCount: number;
    edgeCount: number;
    edges: DependencyGraphEdge[];
  };
}

export interface LoadTestMetrics {
  concurrency: number;
  scenario: 'normal' | 'peak' | 'stress' | 'spike' | 'endurance';
  totalRequests: number;
  successCount: number;
  errorCount: number;
  timeoutCount: number;
  errorRatePercent: number;
  timeoutRatePercent: number;
  requestsPerSecond: number;
  avgLatencyMs: number;
  medianLatencyMs: number;
  p90LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  status: AuditExecutionStatus;
  note?: string;
}

export interface CoreWebVitalsMetrics {
  measured: boolean;
  status: AuditExecutionStatus;
  reason?: string;
  ttfbMs: number | null;
  fcpMs: number | null;
  lcpMs: number | null;
  cls: number | null;
  inpEstimatedMs: number | null;
  domNodes: number | null;
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: { url: string; status: number | string }[];
}

export interface PerformanceBenchmarkReport {
  bundleStats: {
    distPresent: boolean;
    totalJsBytes: number;
    totalCssBytes: number;
    largestChunks: { file: string; bytes: number }[];
    largeImages: { file: string; bytes: number }[];
  };
  coreWebVitals: CoreWebVitalsMetrics;
  backendRuntime: {
    rssMb: number;
    heapUsedMb: number;
    cpuLoad1m: number;
    nodeVersion: string;
  };
  loadTests: LoadTestMetrics[];
}

export interface CompatibilityViewportResult {
  viewportName: string;
  width: number;
  height: number;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  status: AuditExecutionStatus;
  horizontalOverflowPx: number | null;
  clippedElementsCount: number | null;
  smallTouchTargetsCount: number | null;
  unreadableTextCount: number | null;
  screenshotPath?: string;
  reason?: string;
}

export interface CompatibilityMatrixReport {
  browserEngine: string;
  browserAvailable: boolean;
  osPlatform: string;
  viewports: CompatibilityViewportResult[];
  desktopBrowsers: { name: string; status: AuditExecutionStatus; note: string }[];
  mobileBrowsers: { name: string; status: AuditExecutionStatus; note: string }[];
}

export interface AccessibilitySummaryReport {
  wcagTarget: 'WCAG 2.2 AA';
  automatedScanner: string;
  manualChecksRequired: string[];
  staticMetrics: {
    hasHtmlLang: boolean;
    hasViewportMeta: boolean;
    hasPageTitle: boolean;
    imgMissingAltCount: number;
    iconButtonsMissingLabelCount: number;
    inputsMissingLabelCount: number;
    outlineNoneWithoutFocusVisibleCount: number;
    tabularNumsUsageCount: number;
  };
  domAudit: {
    executed: boolean;
    status: AuditExecutionStatus;
    reason?: string;
    imagesWithoutAlt: number | null;
    buttonsWithoutAccessibleName: number | null;
    inputsWithoutLabel: number | null;
    headingSkips: number | null;
    focusableCount: number | null;
    keyboardTabVerified: boolean;
  };
}

export interface DimensionAuditResult {
  dimension: AuditDimensionId;
  label: string;
  weight: number;
  status: AuditExecutionStatus;
  score: number | null; // null when NOT_TESTED / BLOCKED
  coveragePercent: number;
  confidencePercent: number;
  passedChecks: number;
  failedChecks: number;
  warningChecks: number;
  blockedChecks: number;
  notTestedChecks: number;
  findingsCount: number;
  durationMs: number;
  lastExecutedAt: number;
  summary: string;
}

export interface StrategicOption {
  tier: 'Quick Fix' | 'Standard Engineering Fix' | 'Structural Refactoring' | 'Long-Term Architectural Improvement';
  title: string;
  description: string;
  pros: string[];
  cons: string[];
  risk: string;
  whenToUse: string;
}

export interface DimensionIntelligenceInsight {
  dimension: AuditDimensionId;
  dimensionLabel: string;
  descriptiveAnalysis: string;
  diagnosticAnalysis: string;
  impactAnalysis: {
    endUserExperience: string;
    operationalEfficiency: string;
    dataIntegrity: string;
    security: string;
    businessContinuity: string;
    applicationScalability: string;
  };
  prescriptiveAnalysis: {
    summary: string;
    recommendedActions: string[];
    executionOrder: string[];
    complexity: 'LOW' | 'MEDIUM' | 'HIGH';
    targetModules: string[];
    expectedResult: string;
    validationCriteria: string;
  };
  strategicRecommendations: StrategicOption[];
}

export interface AuditComparisonDiff {
  previousAuditId: string;
  previousTimestamp: number;
  previousOverallScore: number | null;
  currentOverallScore: number | null;
  scoreDelta: number | null;
  dimensionDeltas: {
    dimension: AuditDimensionId;
    label: string;
    previousScore: number | null;
    currentScore: number | null;
    delta: number | null;
  }[];
  newFindingTitles: string[];
  resolvedFindingTitles: string[];
  regressionFindingTitles: string[];
}

export interface AuditReportSection {
  number: number;
  title: string;
  summary: string;
  details: string[];
}

export interface AuditRunConfig {
  targetPath: string;
  targetUrl?: string;
  environment: AuditEnvironment;
  modules?: AuditDimensionId[];
  allowLoadTestOnProduction?: boolean;
  captureScreenshots?: boolean;
  triggeredBy?: string;
  retestOfAuditId?: string;
}

export interface AuditExecutionLog {
  timestamp: number;
  phase: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS';
  message: string;
}

export interface AuditReport {
  auditId: string;
  createdAt: number;
  completedAt: number;
  durationMs: number;
  config: AuditRunConfig;
  overallScore: number | null;
  classification: AuditClassification;
  coveragePercent: number;
  confidencePercent: number;
  productionReadiness: ProductionReadinessStatus;
  productionReadinessReason: string;
  criticalBlockersCount: number;
  counts: {
    totalTests: number;
    passed: number;
    failed: number;
    warnings: number;
    blocked: number;
    notTested: number;
    notApplicable: number;
    totalFindings: number;
    criticalFindings: number;
    highFindings: number;
    mediumFindings: number;
    lowFindings: number;
    untestedModules: number;
  };
  weightingMethodology: string;
  dimensions: DimensionAuditResult[];
  repository: RepositoryArchitectureReport;
  tests: TestExecutionRecord[];
  findings: AuditFinding[];
  performance: PerformanceBenchmarkReport;
  accessibility: AccessibilitySummaryReport;
  compatibility: CompatibilityMatrixReport;
  intelligence: DimensionIntelligenceInsight[];
  reportSections: AuditReportSection[];
  comparison?: AuditComparisonDiff | null;
  logs: AuditExecutionLog[];
}

export interface AuditHistorySummary {
  auditId: string;
  createdAt: number;
  durationMs: number;
  environment: AuditEnvironment;
  targetPath: string;
  targetUrl?: string;
  overallScore: number | null;
  classification: AuditClassification;
  coveragePercent: number;
  productionReadiness: ProductionReadinessStatus;
  criticalFindings: number;
  totalFindings: number;
  passedTests: number;
  failedTests: number;
}
