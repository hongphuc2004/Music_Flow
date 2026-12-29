const test = require("node:test");
const assert = require("node:assert/strict");
const { parseSongFilename, extractAudioAndMatchMetadata } = require("../src/utils/songMetadataMatch.util");

const dbArtists = [{ _id: "1", name: "H2K" }, { _id: "2", name: "Vũ" }];

test("batch preview uses channel attribution in either order, including new artists", async t => {
  t.mock.method(global, "fetch", async () => ({ ok: false }));
  for (const title of ["Em Có Biết", "Hỏi Vợ Ngoại Thành"]) {
    for (const originalname of [title + " - H2K - H2K Music.mp3", "H2K – " + title + " – H2K Official.mp3"]) {
      const preview = await extractAudioAndMatchMetadata({ originalname });
      assert.equal(preview.title, title);
      assert.deepEqual(preview.unmatchedArtistNames, ["H2K"]);
      const known = await extractAudioAndMatchMetadata({ originalname, dbArtists });
      assert.equal(known.title, title);
      assert.deepEqual(known.matchedArtists, [dbArtists[0]]);
      assert.deepEqual(known.unmatchedArtistNames, []);
    }
  }
});

test("filename matching uses full artist tokens, keeps collaborators and respects partial tags", () => {
  for (const options of [{ dbArtists }, { tagTitle: "Em Có Biết" }, { tagArtist: "H2K" }]) {
    assert.deepEqual(parseSongFilename("Em Có Biết - H2K.mp3", options),
      { titleText: "Em Có Biết", artistText: "H2K" });
  }
  assert.deepEqual(parseSongFilename("Tên Bài - Vũ ft. H2K - Vũ Music.mp3", { dbArtists }),
    { titleText: "Tên Bài", artistText: "Vũ ft. H2K" });
  assert.deepEqual(parseSongFilename("Artist - Vùng Trời.mp3", { dbArtists }),
    { titleText: "Vùng Trời", artistText: "Artist" });
  assert.deepEqual(parseSongFilename("Tên Bài.mp3"), { titleText: "Tên Bài", artistText: "" });
});

test("a paired catalog result resolves a filename with no artist or channel hints", async t => {
  t.mock.method(global, "fetch", async url => String(url).includes("itunes.apple.com")
    ? { ok: true, json: async () => ({ results: [{ trackName: "Em Có Biết", artistName: "H2K" }] }) }
    : { ok: false });
  const preview = await extractAudioAndMatchMetadata({ originalname: "Em Có Biết - H2K.mp3" });
  assert.equal(preview.title, "Em Có Biết");
  assert.deepEqual(preview.artistTokens, ["H2K"]);
});
