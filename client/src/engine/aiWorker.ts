import { computeBestAiMove, type AiMoveResult } from './aiEngine';
import type { DifficultyLevel } from '../types/chess';

export interface AiWorkerRequest {
  requestId: number;
  fen: string;
  difficulty: DifficultyLevel;
}

export interface AiWorkerResponse {
  requestId: number;
  result: AiMoveResult | null;
}

self.onmessage = (event: MessageEvent<AiWorkerRequest>) => {
  const { requestId, fen, difficulty } = event.data;
  const result = computeBestAiMove(fen, difficulty);
  const response: AiWorkerResponse = { requestId, result };
  self.postMessage(response);
};
