const express = require("express");
const router = express.Router();
const aiController = require("../controllers/ai.controller");
const ttsController = require("../controllers/tts.controller");
const authMiddleware = require("../middleware/auth.middleware");

const rateLimit = require("express-rate-limit");
const ttsLimiter = rateLimit({
  windowMs: 60000,
  max: 20,
  keyGenerator: req => String(req.userId),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: "TTS_BUSY", message: "Vui lòng thử lại sau." },
});
router.post("/tts", authMiddleware, ttsLimiter, ttsController.synthesizeSpeech);

router.post("/playlist", authMiddleware, aiController.aiPlaylist);
router.get("/mood/history", authMiddleware, aiController.getMoodHistory);
router.get("/mood/conversations/:conversationId", authMiddleware, aiController.getMoodConversation);
router.delete("/mood/conversations/:conversationId", authMiddleware, aiController.deleteMoodConversation);

module.exports = router;
