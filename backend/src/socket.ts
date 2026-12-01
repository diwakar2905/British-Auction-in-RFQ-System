import { Server as SocketIOServer } from 'socket.io';
import { Server as HTTPServer } from 'http';

let io: SocketIOServer | null = null;

export function initSocket(server: HTTPServer): SocketIOServer {
  io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket) => {
    socket.on('join_rfq', (rfqId: string) => {
      socket.join(`rfq:${rfqId}`);
    });

    socket.on('leave_rfq', (rfqId: string) => {
      socket.leave(`rfq:${rfqId}`);
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function broadcastRFQEvent(rfqId: string, eventName: string, data: any): void {
  if (io) {
    io.to(`rfq:${rfqId}`).emit(eventName, data);
    // Also broadcast general updates to main listing
    io.emit('rfq_list_updated', { rfqId });
  }
}
