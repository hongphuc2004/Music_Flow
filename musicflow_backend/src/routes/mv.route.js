const router = require("express").Router();
const authMiddleware = require("../middleware/auth.middleware");
const mvController = require("../controllers/mv.controller");

router.get("/", mvController.getMvs);
router.post("/:id/play", mvController.registerMvPlay);
router.get("/:idOrSlug", mvController.getMvById);
router.post("/:id/view", mvController.incrementMvView);
router.post("/", authMiddleware, mvController.createMv);
router.delete("/:id", authMiddleware, mvController.deleteMv);

module.exports = router;
