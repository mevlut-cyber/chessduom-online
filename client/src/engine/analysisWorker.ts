import {
  classifyMove,
  evaluateFen,
  type MoveAnnotation,
  type PositionEvaluation,
} from './analysisEngine';

export type AnalysisWorkerRequest =
  | {
      type: 'evaluate_position';
      requestId: number;
      fen: string;
      depth?: number;
      timeLimitMs?: number;
    }
  | {
      type: 'analyze_game';
      requestId: number;
      fens: string[]; // length = moves.length + 1
      playedUcis: string[]; // length = moves.length
    };

export type AnalysisWorkerResponse =
  | {
      type: 'position_result';
      requestId: number;
      fen: string;
      evaluation: PositionEvaluation;
    }
  | {
      type: 'game_ply_result';
      requestId: number;
      ply: number;
      totalPlies: number;
      evaluation: PositionEvaluation;
      annotation?: MoveAnnotation; // ply >= 1 için bir önceki hamlenin etiketi
    }
  | {
      type: 'game_complete';
      requestId: number;
    };

self.onmessage = (event: MessageEvent<AnalysisWorkerRequest>) => {
  const req = event.data;

  if (req.type === 'evaluate_position') {
    const evaluation = evaluateFen(req.fen, req.depth ?? 3, req.timeLimitMs ?? 550);
    const resp: AnalysisWorkerResponse = {
      type: 'position_result',
      requestId: req.requestId,
      fen: req.fen,
      evaluation,
    };
    self.postMessage(resp);
    return;
  }

  if (req.type === 'analyze_game') {
    const { requestId, fens, playedUcis } = req;
    const totalPlies = playedUcis.length;
    let prevEval: PositionEvaluation | null = null;

    for (let i = 0; i < fens.length; i++) {
      const evaluation = evaluateFen(fens[i], 2, 70);
      let annotation: MoveAnnotation | undefined;

      if (i > 0 && prevEval) {
        const moverColor = i % 2 === 1 ? 'w' : 'b';
        annotation = classifyMove({
          moverColor,
          playedUci: playedUcis[i - 1],
          evalBefore: prevEval,
          evalAfter: evaluation,
        });
      }

      const progressMsg: AnalysisWorkerResponse = {
        type: 'game_ply_result',
        requestId,
        ply: i,
        totalPlies,
        evaluation,
        annotation,
      };
      self.postMessage(progressMsg);
      prevEval = evaluation;
    }

    const doneMsg: AnalysisWorkerResponse = { type: 'game_complete', requestId };
    self.postMessage(doneMsg);
  }
};
