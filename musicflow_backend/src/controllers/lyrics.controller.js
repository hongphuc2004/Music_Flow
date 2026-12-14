const lyricsService = require("../services/lyrics.service");

function handleError(res, error, defaultMsg) {
  const status = error.status || 500;
  return res.status(status).json({
    success: false,
    message: error.message || defaultMsg,
  });
}

/**
 * GET /api/artist/songs/:id/lyrics
 */
exports.getSongLyrics = async (req, res) => {
  try {
    const data = await lyricsService.getSongLyricsForArtist(
      req.params.id,
      req.userId,
      req.userRole
    );
    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error, "Không thể tải thông tin lời bài hát");
  }
};

/**
 * PUT /api/artist/songs/:id/lyrics/draft
 */
exports.saveDraftLyrics = async (req, res) => {
  try {
    const result = await lyricsService.saveDraftLyrics(
      req.params.id,
      req.userId,
      req.userRole,
      req.body
    );
    return res.json(result);
  } catch (error) {
    return handleError(res, error, "Không thể lưu bản nháp lời bài hát");
  }
};

/**
 * POST /api/artist/songs/:id/lyrics/publish
 */
exports.publishLyrics = async (req, res) => {
  try {
    const result = await lyricsService.publishLyrics(
      req.params.id,
      req.userId,
      req.userRole,
      req.body
    );
    return res.json(result);
  } catch (error) {
    return handleError(res, error, "Không thể xuất bản lời bài hát");
  }
};

/**
 * POST /api/artist/songs/:id/lyrics/unpublish
 */
exports.unpublishLyrics = async (req, res) => {
  try {
    const result = await lyricsService.unpublishLyrics(
      req.params.id,
      req.userId,
      req.userRole
    );
    return res.json(result);
  } catch (error) {
    return handleError(res, error, "Không thể hủy xuất bản lời bài hát");
  }
};

/**
 * POST /api/artist/songs/:id/lyrics/auto-fetch
 */
exports.autoFetchLyrics = async (req, res) => {
  try {
    const result = await lyricsService.autoFetchLyricsToDraft(
      req.params.id,
      req.userId,
      req.userRole
    );
    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    return handleError(res, error, "Không thể tìm lời bài hát tự động");
  }
};

/**
 * POST /api/artist/songs/:id/lyrics/alignment
 */
exports.triggerAlignment = async (req, res) => {
  try {
    const data = await lyricsService.triggerAlignmentJob(
      req.params.id,
      req.userId,
      req.userRole,
      req.body
    );
    return res.status(data.isCached ? 200 : 202).json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error, "Không thể khởi tạo tác vụ AI căn nhịp");
  }
};

/**
 * GET /api/artist/songs/:id/lyrics/alignment/status
 */
exports.getAlignmentStatus = async (req, res) => {
  try {
    const data = await lyricsService.getAlignmentJobStatus(
      req.params.id,
      req.userId,
      req.userRole
    );
    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error, "Không thể kiểm tra trạng thái tác vụ AI căn nhịp");
  }
};

/**
 * POST /api/artist/songs/:id/lyrics/alignment/cancel
 */
exports.cancelAlignment = async (req, res) => {
  try {
    const data = await lyricsService.cancelAlignmentJob(
      req.params.id,
      req.userId,
      req.userRole
    );
    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error, "Không thể hủy tác vụ AI căn nhịp");
  }
};

/**
 * POST /api/artist/songs/:id/lyrics/transcribe
 */
exports.triggerTranscription = async (req, res) => {
  try {
    const data = await lyricsService.triggerTranscriptionJob(
      req.params.id,
      req.userId,
      req.userRole,
      req.body
    );
    return res.status(data.isCached ? 200 : 202).json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error, "Không thể khởi tạo tác vụ nhận diện lời từ audio");
  }
};

/**
 * GET /api/artist/songs/:id/lyrics/transcription/status
 */
exports.getTranscriptionStatus = async (req, res) => {
  try {
    const data = await lyricsService.getTranscriptionJobStatus(
      req.params.id,
      req.userId,
      req.userRole
    );
    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error, "Không thể kiểm tra trạng thái nhận diện lời");
  }
};

