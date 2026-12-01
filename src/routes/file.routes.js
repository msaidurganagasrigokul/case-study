const router = require('express').Router();
const upload = require('../middlewares/upload');
const v = require('../middlewares/validate');
const ctrl = require('../controllers/file.controller');

// Multer parses multipart fields and saves the file before upload validation runs.
router.route('/')
  .post(upload.single('file'), v.validateUpload, ctrl.upload)
  .get(v.validateListQuery, ctrl.list);

router.get('/:id/download', v.validateId, ctrl.download);

router.route('/:id')
  .get(v.validateId, ctrl.getOne)
  // validateId runs before multer, so a request with a bad id never writes a file to disk
  .put(v.validateId, upload.single('file'), v.validateUpdate, ctrl.update)
  .delete(v.validateId, ctrl.remove);

module.exports = router;
