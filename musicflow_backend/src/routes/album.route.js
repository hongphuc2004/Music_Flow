const router = require("express").Router();
const albumController = require("../controllers/album.controller");

router.get("/", albumController.getAlbums);
router.get("/:idOrSlug", albumController.getAlbumById);

module.exports = router;
