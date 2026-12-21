import type { ChangedFile, ReviewFinding } from '../types'
import { analyzePullRequest, type AnalysisStats } from './engine'

export interface ReviewRequest {
  reviewId: string
  files: ChangedFile[]
  signal?: { aborted: boolean }
  onProgress?: (done: number, total: number, file: string) => void
}

export interface ReviewResponse {
  findings: ReviewFinding[]
  stats: AnalysisStats
  providerId: string
}

/**
 * Every analysis backend implements this interface.
 *
 * Today only the LocalRuleEngineProvider exists. A future server-backed AI
 * provider (which would need to hold its API key server-side) can be added
 * without changing any UI code: implement ReviewProvider and register it.
 *
 *   class RemoteAiProvider implements ReviewProvider {
 *     readonly id = 'remote-ai'
 *     readonly label = 'Remote AI review'
 *     readonly networkRequired = true
 *     async analyze(req: ReviewRequest) { ... fetch('/api/review', ...) ... }
 *   }
 */
export interface ReviewProvider {
  readonly id: string
  readonly label: string
  /** True if the provider sends code off the device (none do today). */
  readonly networkRequired: boolean
  analyze(request: ReviewRequest): Promise<ReviewResponse>
}

/** Deterministic local rule engine. Runs entirely in the browser. */
export class LocalRuleEngineProvider implements ReviewProvider {
  readonly id = 'local-engine'
  readonly label = 'Local deterministic rule engine'
  readonly networkRequired = false

  async analyze(request: ReviewRequest): Promise<ReviewResponse> {
    const result = analyzePullRequest(request.reviewId, request.files, {
      signal: request.signal,
      onProgress: request.onProgress,
    })
    return { ...result, providerId: this.id }
  }
}

export const localProvider = new LocalRuleEngineProvider()

/** Providers available in this build. */
export const REVIEW_PROVIDERS: ReviewProvider[] = [localProvider]
