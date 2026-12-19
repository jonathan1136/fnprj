import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { uploadsDirectory } from '../media.js';
import { authenticate, authorize } from '../middleware/auth.js';

export const mediaRouter = Router();
mediaRouter.use(authenticate, authorize('questions.manage'));

const imageTypes = {
  'image/png': { extension: 'png', signature: (buffer: Buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  'image/jpeg': { extension: 'jpg', signature: (buffer: Buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  'image/gif': { extension: 'gif', signature: (buffer: Buffer) => ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii')) },
  'image/webp': { extension: 'webp', signature: (buffer: Buffer) => buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP' },
} as const;

mediaRouter.post('/images', async (req, res, next) => {
  try {
    const { dataUrl } = z.object({ dataUrl: z.string().max(7_500_000) }).parse(req.body);
    const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
    if (!match) throw new ApiError(400, 'INVALID_IMAGE', 'รองรับเฉพาะรูป PNG, JPEG, GIF และ WebP');
    const mimeType = match[1] as keyof typeof imageTypes;
    const buffer = Buffer.from(match[2]!, 'base64');
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) throw new ApiError(413, 'IMAGE_TOO_LARGE', 'รูปภาพต้องมีขนาดไม่เกิน 5 MB');
    const imageType = imageTypes[mimeType];
    if (!imageType.signature(buffer)) throw new ApiError(400, 'INVALID_IMAGE', 'ข้อมูลไฟล์ไม่ตรงกับชนิดรูปภาพ');
    const fileName = `${randomUUID()}.${imageType.extension}`;
    await writeFile(`${uploadsDirectory}/${fileName}`, buffer, { flag: 'wx' });
    const url = `${req.protocol}://${req.get('host')}/uploads/${fileName}`;
    res.status(201).json({ data: { url, mimeType, size: buffer.length } });
  } catch (error) { next(error); }
});
