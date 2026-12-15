import multer from 'multer'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function acceptOnly(allowed, message) {
  return (_req, file, cb) => {
    if (allowed(file)) return cb(null, true)
    cb(Object.assign(new Error(message), { status: 400 }), false)
  }
}

// Files are held in memory, then saved to the private bucket.
export const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: acceptOnly(file => IMAGE_TYPES.includes(file.mimetype), 'Only JPEG, PNG and WebP images are allowed.'),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
})

// ID documents can also be a PDF. The selfie must be a photo.
export const uploadIdentity = multer({
  storage: multer.memoryStorage(),
  fileFilter: acceptOnly(
    file => IMAGE_TYPES.includes(file.mimetype) || (file.fieldname === 'document' && file.mimetype === 'application/pdf'),
    'Upload your ID as a JPEG, PNG, WebP or PDF file. The selfie must be a photo.'
  ),
  limits: { fileSize: 20 * 1024 * 1024 },
})
