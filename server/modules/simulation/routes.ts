import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import {
  getEngine, pauseEngine, resumeEngine, setSpeed, setFrozen, resetEngine, tickPayload, jumpToPhase,
  setDemoModeInEngine,
  type EngineSpeed, type ScenarioPhase,
} from '../../simulation/engine.js';

const SPEEDS: EngineSpeed[] = [0.1, 0.25, 1, 4];
const PHASES: ScenarioPhase[] = ['warning', 'impact', 'peak_response', 'recovery'];

function statusFor(hazard: ReturnType<typeof hazardModeSchema.parse>) {
  const engine = getEngine(hazard);
  if (!engine) return null;
  return tickPayload(engine);
}

export async function simulationRoutes(app: FastifyInstance) {
  app.get('/status', { preHandler: authenticate }, async (req, reply) => {
    const hazard = hazardModeSchema.safeParse((req.query as Record<string, string>).scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const status = statusFor(hazard.data);
    if (!status) {
      reply.code(404).send({ error: 'not_found', message: 'No running simulation for this scenario.' });
      return;
    }
    reply.send(status);
  });

  app.post('/control', { preHandler: [authenticate, requireRole(CAPABILITIES.controlSimulation)] }, async (req, reply) => {
    const body = req.body as { scenarioHazard?: string; action?: string; speed?: number; phase?: string; on?: boolean };
    const hazard = hazardModeSchema.safeParse(body.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    switch (body.action) {
      case 'pause':
        pauseEngine(hazard.data);
        break;
      case 'resume':
        resumeEngine(hazard.data);
        break;
      case 'freeze':
        setFrozen(hazard.data, true);
        break;
      case 'unfreeze':
        setFrozen(hazard.data, false);
        break;
      case 'speed': {
        const speed = SPEEDS.includes(body.speed as EngineSpeed) ? (body.speed as EngineSpeed) : null;
        if (!speed) {
          reply.code(400).send({ error: 'validation_error', message: 'speed must be 0.1, 0.25, 1 or 4.' });
          return;
        }
        setSpeed(hazard.data, speed);
        break;
      }
      case 'reset':
        await resetEngine(hazard.data);
        break;
      case 'demoMode':
        setDemoModeInEngine(hazard.data, body.on === true);
        break;
      case 'jumpToPhase': {
        const phase = PHASES.includes(body.phase as ScenarioPhase) ? (body.phase as ScenarioPhase) : null;
        if (!phase) {
          reply.code(400).send({ error: 'validation_error', message: `phase must be one of ${PHASES.join(', ')}.` });
          return;
        }
        await jumpToPhase(hazard.data, phase);
        break;
      }
      default:
        reply.code(400).send({ error: 'validation_error', message: 'Unknown action.' });
        return;
    }
    const status = statusFor(hazard.data);
    reply.send(status ?? { ok: true });
  });
}
