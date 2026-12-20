import { WebSocketServer } from 'ws';
import { Device } from '../models/Device.js';
import { sha256Hex, timingSafeEqualHex } from '../crypto/secrets.js';
import { logger } from './logger.js';

const agentSockets = new Map(); // deviceId -> WebSocket
let wss = null;

export function attachWebSocketHub(httpServer) {
  wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/agent',
    maxPayload: 128 * 1024,
  });

  wss.on('connection', async (socket, req) => {
    try {
      const url = new URL(req.url || '/ws/agent', 'http://localhost');
      const deviceId = req.headers['x-nexus-device-id'] || url.searchParams.get('deviceId') || '';
      const credential =
        extractBearer(req.headers.authorization) || req.headers['x-nexus-credential'] || '';

      if (!deviceId || !credential) {
        socket.close(4401, 'Missing device authentication headers');
        return;
      }

      const device = await Device.findOne({ deviceId }).select('+credentialHash');
      if (!device || device.pairingState !== 'paired' || !device.credentialHash) {
        socket.close(4403, 'Device not authorized');
        return;
      }

      const providedHash = sha256Hex(credential);
      if (!timingSafeEqualHex(device.credentialHash, providedHash)) {
        socket.close(4403, 'Invalid device credential');
        return;
      }

      // Close previous socket for same device if still open
      const existing = agentSockets.get(deviceId);
      if (existing && existing !== socket && existing.readyState === 1) {
        existing.close(4000, 'Superseded by newer connection');
      }

      agentSockets.set(deviceId, socket);
      const forwardedFor = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'];
      const remoteIp = String(
        (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)?.split(',')[0]?.trim() ||
          req.socket?.remoteAddress ||
          ''
      ).slice(0, 100);
      const forwardedProto = req.headers['x-forwarded-proto'];
      const isTls =
        Boolean(req.socket?.encrypted) ||
        String(forwardedProto || '').toLowerCase().includes('https');

      await Device.updateOne(
        { _id: device._id },
        {
          $set: { wsConnected: true, lastHeartbeatAt: new Date() },
          $push: {
            recentRequests: {
              $each: [
                {
                  timestamp: new Date(),
                  protocol: isTls ? 'WSS' : 'WS',
                  method: 'CONNECT',
                  path: '/ws/agent',
                  remoteIp,
                },
              ],
              $slice: -20,
            },
          },
        }
      );
      logger.info('Agent WebSocket connected', { deviceId });

      socket.send(
        JSON.stringify({
          type: 'welcome',
          deviceId,
          serverTime: new Date().toISOString(),
        })
      );

      socket.isAlive = true;
      socket.on('pong', () => {
        socket.isAlive = true;
      });

      socket.on('message', async (raw) => {
        try {
          const msg = JSON.parse(String(raw));
          if (msg.type === 'ping') {
            await Device.updateOne({ _id: device._id }, { $set: { lastHeartbeatAt: new Date() } });
            socket.send(JSON.stringify({ type: 'pong', serverTime: new Date().toISOString() }));
          }
        } catch {
          socket.send(JSON.stringify({ type: 'error', message: 'Invalid JSON payload' }));
        }
      });

      socket.on('close', async () => {
        if (agentSockets.get(deviceId) === socket) {
          agentSockets.delete(deviceId);
          try {
            await Device.updateOne({ _id: device._id }, { $set: { wsConnected: false } });
          } catch (err) {
            logger.error('Failed to mark wsConnected false', { deviceId, error: err.message });
          }
          logger.info('Agent WebSocket disconnected', { deviceId });
        }
      });

      socket.on('error', (err) => {
        logger.warn('Agent WebSocket error', { deviceId, error: err.message });
      });
    } catch (err) {
      logger.error('Agent WebSocket upgrade error', { error: err.message });
      socket.close(1011, 'Internal server error');
    }
  });

  const interval = setInterval(() => {
    if (!wss) return;
    for (const socket of wss.clients) {
      if (socket.isAlive === false) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30000);
  interval.unref();

  return wss;
}

export function pushCommandToAgent(deviceId, commandEnvelope) {
  const socket = agentSockets.get(deviceId);
  if (!socket || socket.readyState !== 1) {
    return false;
  }
  try {
    socket.send(JSON.stringify({ type: 'command', command: commandEnvelope }));
    return true;
  } catch (err) {
    logger.warn('Failed to push command over WebSocket', { deviceId, error: err.message });
    return false;
  }
}

export function disconnectAgentSocket(deviceId, reason = 'Revoked') {
  const socket = agentSockets.get(deviceId);
  if (socket) {
    try {
      socket.close(4403, reason);
    } catch {
      socket.terminate();
    }
    agentSockets.delete(deviceId);
  }
}

export function getConnectedAgentCount() {
  return agentSockets.size;
}

function extractBearer(authHeader) {
  if (!authHeader || !String(authHeader).startsWith('Bearer ')) return '';
  return String(authHeader).slice(7).trim();
}
