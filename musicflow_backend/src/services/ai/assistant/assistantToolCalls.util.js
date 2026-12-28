const MAX_ASSISTANT_TOOL_CALLS = 3;

function mergeAssistantToolCallResults(results, truncatedCallCount = 0) {
  const songs = [];
  const songIds = new Set();
  for (const result of results) {
    for (const song of result.songs || []) {
      const id = song?._id?.toString() || song?.id?.toString();
      if (!id || !songIds.has(id)) {
        songs.push(song);
        if (id) songIds.add(id);
      }
    }
  }

  const externalLinks = [];
  const linkUrls = new Set();
  for (const result of results) {
    for (const link of result.metadata?.externalLinks || []) {
      if (link.url && !linkUrls.has(link.url)) {
        externalLinks.push(link);
        linkUrls.add(link.url);
      }
    }
  }

  const metadata = Object.assign({}, ...results.map((result) => result.metadata || {}));
  if (results.length > 1) {
    metadata.toolResults = results.map(({ toolName, metadata: toolMetadata }) => ({
      toolName,
      metadata: toolMetadata || {},
    }));
  }
  if (songs.length > 0) metadata.songs = songs;
  if (externalLinks.length > 0) metadata.externalLinks = externalLinks;
  if (truncatedCallCount > 0) metadata.truncatedToolCallCount = truncatedCallCount;

  const assistantText = results
    .map((result) => result.assistantText?.trim())
    .filter(Boolean)
    .join("\n\n");
  const truncationNotice = truncatedCallCount > 0
    ? `\n\nMình đã xử lý tối đa ${MAX_ASSISTANT_TOOL_CALLS} yêu cầu trong một lượt. Bạn gửi phần còn lại ở tin nhắn tiếp theo nhé.`
    : "";

  return {
    assistantText: `${assistantText}${truncationNotice}`,
    clientActions: results.flatMap((result) => result.clientActions || []),
    playlist: [...results].reverse().find((result) => result.playlist)?.playlist || null,
    songs,
    metadata,
  };
}

async function executeAssistantToolCalls(calls, invokeTool) {
  const callsToExecute = calls.slice(0, MAX_ASSISTANT_TOOL_CALLS);
  const results = [];

  // Sequential execution avoids racing tool side effects and preserves call order.
  for (const call of callsToExecute) {
    try {
      const result = await invokeTool(call);
      results.push({ ...result, toolName: result?.toolName || call.name });
    } catch (error) {
      console.error(`Assistant tool '${call.name}' failed:`, error);
      results.push({
        toolName: call.name,
        assistantText: "Mình chưa thể hoàn tất một phần yêu cầu này. Bạn thử lại giúp mình nhé.",
        clientActions: [],
        songs: [],
        playlist: null,
        metadata: { type: "tool_execution_failed", toolName: call.name },
      });
    }
  }

  return mergeAssistantToolCallResults(
    results,
    calls.length - callsToExecute.length
  );
}

module.exports = {
  MAX_ASSISTANT_TOOL_CALLS,
  executeAssistantToolCalls,
  mergeAssistantToolCallResults,
};
