import type { NextApiRequest, NextApiResponse } from 'next';
import multer from 'multer';
import path from 'path';
import { promisify } from 'util';
import fs from 'fs';

function getIncrementalFileName(originalPath: string): string {
  const dir = path.dirname(originalPath);
  const ext = path.extname(originalPath);
  const baseNameWithoutExt = path.basename(originalPath, ext);

  let counter = 0;
  let finalPath = originalPath;
  while (fs.existsSync(finalPath)) {
    counter++;
    finalPath = path.join(dir, `${baseNameWithoutExt} (${counter})${ext}`);
  }

  return path.basename(finalPath);
}
const upload = multer({
  storage: multer.diskStorage({
    destination: './src/hop',
    filename: function (req, file, cb) {
      const originalName = file.originalname;
      const fullPath = path.join('./src/hop', originalName);
      const finalFilename = getIncrementalFileName(fullPath);

      cb(null, finalFilename);
    },
  }),
});

const runMiddleware = promisify(upload.array('files'));

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    if (!fs.existsSync('./src/hop')) {
      fs.mkdirSync('./src/hop', { recursive: true });
    }

    // @ts-ignore
    await runMiddleware(req, res);

    const files = (req as any).files;

    const fileData = files.map((file: any) => ({
      originalName: file.originalname,
      filename: file.filename,
      path: `/hop/${file.filename}`,
      size: file.size,
    }));

    res.status(200).json({ success: true, files: fileData });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error uploading files' });
  }
}
