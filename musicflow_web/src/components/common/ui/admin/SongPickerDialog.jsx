import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  TextField,
  InputAdornment,
  IconButton,
  Button,
  Chip,
  Stack,
  Tabs,
  Tab,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Autocomplete,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Checkbox,
  Avatar,
  LinearProgress,
  Tooltip,
} from '@mui/material';
import {
  Search as SearchIcon,
  Close as CloseIcon,
  MusicNoteRounded as MusicNoteIcon,
  FilterAltOffRounded as ClearFilterIcon,
  WorkspacePremiumRounded as PremiumIcon,
  VisibilityOffRounded as PrivateIcon,
  LibraryMusicRounded as LibraryMusicIcon,
  CheckCircleRounded as SelectedIcon,
} from '@mui/icons-material';
import { songsApi, topicsApi, accountsApi } from '../../../../services/admin.service';
import EnhancedPagination from '../EnhancedPagination';
import { useLanguage } from '../../../../context/LanguageContext';

const formatDuration = (seconds) => {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return '--:--';
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const getArtistText = (song) => {
  if (song?.artist) return song.artist;
  if (Array.isArray(song?.artists) && song.artists.length > 0) {
    return song.artists
      .map((a) => (typeof a === 'object' ? a?.name : ''))
      .filter(Boolean)
      .join(', ');
  }
  return '';
};

function SongPickerDialog({
  open,
  onClose,
  selectedSongIds = [],
  initialSelectedSongs = [],
  onChangeSelectedIds,
  title: titleProp,
}) {
  const { t } = useLanguage();
  const title = titleProp ?? t('adminPortal.songPicker.defaultTitle', 'Lựa chọn bài hát vào danh sách');
  const sortOptions = useMemo(() => [
    { value: 'createdAt:desc', label: t('adminPortal.songPicker.sortNewest', 'Mới nhất') },
    { value: 'title:asc', label: t('adminPortal.songPicker.sortTitleAsc', 'Tên bài hát (A → Z)') },
    { value: 'title:desc', label: t('adminPortal.songPicker.sortTitleDesc', 'Tên bài hát (Z → A)') },
    { value: 'playCount:desc', label: t('adminPortal.songPicker.sortMostPlayed', 'Nghe nhiều nhất') },
    { value: 'likeCount:desc', label: t('adminPortal.songPicker.sortMostLiked', 'Thích nhiều nhất') },
  ], [t]);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'selected'
  const [songs, setSongs] = useState([]);
  const [totalSongs, setTotalSongs] = useState(0);
  const [loading, setLoading] = useState(false);

  // Pagination (server-side for 'all' tab)
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  // Search & filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [topicId, setTopicId] = useState('');
  const [selectedArtist, setSelectedArtist] = useState(null);
  const [isPremiumFilter, setIsPremiumFilter] = useState('');
  const [isPublicFilter, setIsPublicFilter] = useState('');
  const [sortOption, setSortOption] = useState('createdAt:desc');

  // Filter dropdown options
  const [topics, setTopics] = useState([]);
  const [artists, setArtists] = useState([]);
  const optionsLoadedRef = useRef(false);

  // Cache song metadata by ID so the "Đã chọn" tab always shows info across pages
  const [songCache, setSongCache] = useState({});

  useEffect(() => {
    if (!Array.isArray(initialSelectedSongs) || initialSelectedSongs.length === 0) return;
    setSongCache((prev) => {
      const next = { ...prev };
      initialSelectedSongs.forEach((song) => {
        if (song && song._id) {
          next[song._id] = { ...next[song._id], ...song };
        }
      });
      return next;
    });
  }, [initialSelectedSongs]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load topics & artists once when dialog opens
  useEffect(() => {
    if (!open || optionsLoadedRef.current) return;
    optionsLoadedRef.current = true;

    const loadFilterOptions = async () => {
      try {
        const [topicsRes, accountsRes] = await Promise.all([
          topicsApi.getAll({ page: 1, limit: 200 }),
          accountsApi.getAll(),
        ]);
        setTopics(topicsRes.data?.topics || []);
        const artistList = (accountsRes.data?.accounts || [])
          .filter((acc) => acc.role === 'artist')
          .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'vi'));
        setArtists(artistList);
      } catch {
        optionsLoadedRef.current = false;
      }
    };

    loadFilterOptions();
  }, [open]);

  // Reset transient state when closing/reopening
  useEffect(() => {
    if (open) {
      setActiveTab('all');
      setPage(0);
    }
  }, [open]);

  const fetchSongs = useCallback(async () => {
    if (!open) return;
    try {
      setLoading(true);
      const [sortBy, order] = sortOption.split(':');
      const params = {
        page: page + 1,
        limit: rowsPerPage,
        sortBy,
        order,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (topicId) params.topicId = topicId;
      if (selectedArtist?._id) params.artistId = selectedArtist._id;
      if (isPremiumFilter !== '') params.isPremium = isPremiumFilter;
      if (isPublicFilter !== '') params.isPublic = isPublicFilter;

      const response = await songsApi.getAll(params);
      const fetched = response.data?.songs || [];
      setSongs(fetched);
      setTotalSongs(response.data?.pagination?.total || 0);

      if (fetched.length > 0) {
        setSongCache((prev) => {
          const next = { ...prev };
          fetched.forEach((song) => {
            if (song?._id) next[song._id] = song;
          });
          return next;
        });
      }
    } catch {
      setSongs([]);
      setTotalSongs(0);
    } finally {
      setLoading(false);
    }
  }, [
    open,
    page,
    rowsPerPage,
    debouncedSearch,
    topicId,
    selectedArtist,
    isPremiumFilter,
    isPublicFilter,
    sortOption,
  ]);

  useEffect(() => {
    if (open && activeTab === 'all') {
      fetchSongs();
    }
  }, [open, activeTab, fetchSongs]);

  const selectedSet = useMemo(() => new Set(selectedSongIds), [selectedSongIds]);

  const selectedSongsList = useMemo(() => {
    const keyword = searchInput.trim().toLowerCase();
    return selectedSongIds
      .map((id) => songCache[id] || { _id: id, title: t('adminPortal.songPicker.fallbackSongTitle', { suffix: id.slice(-6), defaultValue: 'Bài hát ({{suffix}})' }), artist: '' })
      .filter((song) => {
        if (!keyword) return true;
        const titleMatch = String(song.title || '').toLowerCase().includes(keyword);
        const artistMatch = getArtistText(song).toLowerCase().includes(keyword);
        return titleMatch || artistMatch;
      });
  }, [selectedSongIds, songCache, searchInput, t]);

  const displayedRows = activeTab === 'all' ? songs : selectedSongsList;

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      topicId ||
      selectedArtist ||
      isPremiumFilter !== '' ||
      isPublicFilter !== '' ||
      sortOption !== 'createdAt:desc'
  );

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTopicId('');
    setSelectedArtist(null);
    setIsPremiumFilter('');
    setIsPublicFilter('');
    setSortOption('createdAt:desc');
    setPage(0);
  };

  const toggleSong = (song) => {
    if (!song?._id) return;
    setSongCache((prev) => ({ ...prev, [song._id]: song }));
    const exists = selectedSet.has(song._id);
    const nextIds = exists
      ? selectedSongIds.filter((id) => id !== song._id)
      : [...selectedSongIds, song._id];
    onChangeSelectedIds(nextIds);
  };

  const allDisplayedSelected =
    displayedRows.length > 0 && displayedRows.every((song) => selectedSet.has(song._id));
  const someDisplayedSelected =
    displayedRows.some((song) => selectedSet.has(song._id)) && !allDisplayedSelected;

  const handleToggleAllDisplayed = () => {
    if (displayedRows.length === 0) return;
    if (allDisplayedSelected) {
      const displayedIds = new Set(displayedRows.map((s) => s._id));
      onChangeSelectedIds(selectedSongIds.filter((id) => !displayedIds.has(id)));
    } else {
      const nextCache = { ...songCache };
      const nextIds = [...selectedSongIds];
      displayedRows.forEach((song) => {
        if (song?._id && !selectedSet.has(song._id)) {
          nextCache[song._id] = song;
          nextIds.push(song._id);
        }
      });
      setSongCache(nextCache);
      onChangeSelectedIds(nextIds);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      PaperProps={{
        sx: {
          borderRadius: 3,
          height: { xs: '92vh', md: '82vh' },
          maxHeight: 780,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        },
      }}
    >
      {/* Header */}
      <DialogTitle
        sx={{
          px: 3,
          py: 2,
          borderBottom: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexShrink: 0,
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg, #ff9800 0%, #6c63ff 100%)',
              color: '#fff',
              flexShrink: 0,
            }}
          >
            <LibraryMusicIcon fontSize="small" />
          </Box>
          <Box>
            <Typography variant="h6" fontWeight={800} lineHeight={1.2}>
              {title}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t('adminPortal.songPicker.subtitle', 'Tìm kiếm, lọc theo chủ đề hoặc nghệ sĩ để thêm bài hát vào danh sách phát')}
            </Typography>
          </Box>
        </Stack>

        <Stack direction="row" spacing={1.5} alignItems="center">
          <Chip
            icon={<SelectedIcon sx={{ fontSize: 16 }} />}
            label={t('adminPortal.songPicker.selectedCount', { count: selectedSongIds.length, defaultValue: '{{count}} bài đã chọn' })}
            color="primary"
            size="small"
            sx={{ fontWeight: 700, borderRadius: 1.5 }}
          />
          <IconButton onClick={onClose} size="small" aria-label={t('adminPortal.songPicker.close', 'Đóng')}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      </DialogTitle>

      {/* Main Content */}
      <DialogContent
        sx={{
          p: 0,
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          overflow: 'hidden',
        }}
      >
        {/* Tabs + Search + Filters (Fixed height section, never jumps) */}
        <Box
          sx={{
            px: 3,
            pt: 1.5,
            pb: 2,
            borderBottom: '1px solid',
            borderColor: 'divider',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.015)',
            flexShrink: 0,
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            justifyContent="space-between"
            spacing={1.5}
            sx={{ mb: 1.5 }}
          >
            <Tabs
              value={activeTab}
              onChange={(_, val) => setActiveTab(val)}
              sx={{
                minHeight: 38,
                '& .MuiTab-root': {
                  minHeight: 38,
                  textTransform: 'none',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  px: 2,
                },
              }}
            >
              <Tab value="all" label={`${t('adminPortal.songPicker.tabAll', 'Tất cả bài hát')}${totalSongs ? ` (${totalSongs})` : ''}`} />
              <Tab value="selected" label={`${t('adminPortal.songPicker.tabSelected', 'Đã chọn')} (${selectedSongIds.length})`} />
            </Tabs>

            {hasActiveFilters && (
              <Button
                size="small"
                color="inherit"
                startIcon={<ClearFilterIcon fontSize="small" />}
                onClick={handleResetFilters}
                sx={{
                  textTransform: 'none',
                  fontWeight: 600,
                  color: 'text.secondary',
                  alignSelf: { xs: 'flex-end', sm: 'center' },
                }}
              >
                {t('adminPortal.songPicker.clearFilters', 'Xóa bộ lọc')}
              </Button>
            )}
          </Stack>

          <Stack spacing={1.5}>
            <TextField
              fullWidth
              size="small"
              placeholder={
                activeTab === 'all'
                  ? t('adminPortal.songPicker.searchAllPlaceholder', 'Tìm kiếm theo tên bài hát hoặc tên nghệ sĩ...')
                  : t('adminPortal.songPicker.searchSelectedPlaceholder', 'Lọc nhanh trong danh sách bài hát đã chọn...')
              }
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon color="primary" fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: searchInput ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      onClick={() => {
                        setSearchInput('');
                        setDebouncedSearch('');
                        setPage(0);
                      }}
                    >
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : null,
                sx: { borderRadius: 2 },
              }}
            />

            {activeTab === 'all' && (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: 'repeat(2, 1fr)',
                    md: '1.2fr 1.4fr 1fr 1fr 1.1fr',
                  },
                  gap: 1.25,
                }}
              >
                <FormControl size="small" fullWidth>
                  <InputLabel id="picker-topic-label">{t('adminPortal.songPicker.topicLabel', 'Chủ đề')}</InputLabel>
                  <Select
                    labelId="picker-topic-label"
                    label={t('adminPortal.songPicker.topicLabel', 'Chủ đề')}
                    value={topicId}
                    onChange={(e) => {
                      setTopicId(e.target.value);
                      setPage(0);
                    }}
                    sx={{ borderRadius: 2 }}
                  >
                    <MenuItem value="">{t('adminPortal.songPicker.allTopics', 'Tất cả chủ đề')}</MenuItem>
                    {topics.map((topic) => (
                      <MenuItem key={topic._id} value={topic._id}>
                        {topic.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>

                <Autocomplete
                  size="small"
                  options={artists}
                  value={selectedArtist}
                  onChange={(_, newValue) => {
                    setSelectedArtist(newValue);
                    setPage(0);
                  }}
                  getOptionLabel={(option) => option?.name || ''}
                  isOptionEqualToValue={(option, val) => option._id === val?._id}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={t('adminPortal.songPicker.artistLabel', 'Nghệ sĩ')}
                      placeholder={t('adminPortal.songPicker.artistPlaceholder', 'Chọn nghệ sĩ...')}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                  )}
                />

                <FormControl size="small" fullWidth>
                  <InputLabel id="picker-premium-label">{t('adminPortal.songPicker.tierLabel', 'Gói bài hát')}</InputLabel>
                  <Select
                    labelId="picker-premium-label"
                    label={t('adminPortal.songPicker.tierLabel', 'Gói bài hát')}
                    value={isPremiumFilter}
                    onChange={(e) => {
                      setIsPremiumFilter(e.target.value);
                      setPage(0);
                    }}
                    sx={{ borderRadius: 2 }}
                  >
                    <MenuItem value="">{t('adminPortal.songPicker.all', 'Tất cả')}</MenuItem>
                    <MenuItem value="false">{t('adminPortal.songPicker.free', 'Miễn phí')}</MenuItem>
                    <MenuItem value="true">Premium</MenuItem>
                  </Select>
                </FormControl>

                <FormControl size="small" fullWidth>
                  <InputLabel id="picker-public-label">{t('adminPortal.songPicker.visibilityLabel', 'Hiển thị')}</InputLabel>
                  <Select
                    labelId="picker-public-label"
                    label={t('adminPortal.songPicker.visibilityLabel', 'Hiển thị')}
                    value={isPublicFilter}
                    onChange={(e) => {
                      setIsPublicFilter(e.target.value);
                      setPage(0);
                    }}
                    sx={{ borderRadius: 2 }}
                  >
                    <MenuItem value="">{t('adminPortal.songPicker.all', 'Tất cả')}</MenuItem>
                    <MenuItem value="true">{t('adminPortal.songPicker.public', 'Công khai')}</MenuItem>
                    <MenuItem value="false">{t('adminPortal.songPicker.private', 'Riêng tư')}</MenuItem>
                  </Select>
                </FormControl>

                <FormControl size="small" fullWidth>
                  <InputLabel id="picker-sort-label">{t('adminPortal.songPicker.sortLabel', 'Sắp xếp')}</InputLabel>
                  <Select
                    labelId="picker-sort-label"
                    label={t('adminPortal.songPicker.sortLabel', 'Sắp xếp')}
                    value={sortOption}
                    onChange={(e) => {
                      setSortOption(e.target.value);
                      setPage(0);
                    }}
                    sx={{ borderRadius: 2 }}
                  >
                    {sortOptions.map((opt) => (
                      <MenuItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
            )}
          </Stack>
        </Box>

        {/* Fixed-height progress bar slot so loading never shifts layout */}
        <LinearProgress
          sx={{
            height: 3,
            flexShrink: 0,
            opacity: loading && activeTab === 'all' ? 1 : 0,
            transition: 'opacity 0.15s ease',
          }}
        />

        {/* Scrollable Table Container (flex: 1 keeps dialog height rock solid) */}
        <TableContainer sx={{ flex: 1, overflowY: 'auto' }}>
          <Table size="small" stickyHeader sx={{ tableLayout: 'fixed', minWidth: 720 }}>
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    width: 56,
                    px: 1.5,
                    textAlign: 'center',
                    bgcolor: 'background.paper',
                  }}
                >
                  <Tooltip title={allDisplayedSelected ? t('adminPortal.songPicker.deselectPage', 'Bỏ chọn trang này') : t('adminPortal.songPicker.selectPage', 'Chọn tất cả trang này')}>
                    <Checkbox
                      size="small"
                      checked={allDisplayedSelected}
                      indeterminate={someDisplayedSelected}
                      onChange={handleToggleAllDisplayed}
                      disabled={displayedRows.length === 0}
                    />
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: 'background.paper' }}>
                  {t('adminPortal.songPicker.colSong', 'Bài hát')}
                </TableCell>
                <TableCell sx={{ width: '22%', fontWeight: 700, bgcolor: 'background.paper' }}>
                  {t('adminPortal.songPicker.colArtist', 'Nghệ sĩ')}
                </TableCell>
                <TableCell sx={{ width: '20%', fontWeight: 700, bgcolor: 'background.paper' }}>
                  {t('adminPortal.songPicker.colTopic', 'Chủ đề')}
                </TableCell>
                <TableCell
                  align="right"
                  sx={{ width: 170, fontWeight: 700, bgcolor: 'background.paper', pr: 3 }}
                >
                  {t('adminPortal.songPicker.colPlaysDuration', 'Lượt nghe / Thời lượng')}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {displayedRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 10, borderBottom: 0 }}>
                    <Stack spacing={1} alignItems="center">
                      <MusicNoteIcon sx={{ fontSize: 40, color: 'text.disabled' }} />
                      <Typography variant="body2" fontWeight={700} color="text.secondary">
                        {loading
                          ? t('adminPortal.songPicker.loadingSongs', 'Đang tải danh sách bài hát...')
                          : activeTab === 'selected'
                            ? t('adminPortal.songPicker.noSelectedSongs', 'Chưa có bài hát nào được chọn.')
                            : t('adminPortal.songPicker.noMatchingSongs', 'Không tìm thấy bài hát phù hợp với bộ lọc.')}
                      </Typography>
                      {hasActiveFilters && !loading && (
                        <Button
                          size="small"
                          onClick={handleResetFilters}
                          sx={{ textTransform: 'none', fontWeight: 700 }}
                        >
                          {t('adminPortal.songPicker.resetFilters', 'Đặt lại bộ lọc')}
                        </Button>
                      )}
                    </Stack>
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((song) => {
                  const checked = selectedSet.has(song._id);
                  const artistText = getArtistText(song);
                  const topicList = Array.isArray(song.topicIds) ? song.topicIds : [];

                  return (
                    <TableRow
                      key={song._id}
                      hover
                      selected={checked}
                      onClick={() => toggleSong(song)}
                      sx={{
                        cursor: 'pointer',
                        '&.Mui-selected': {
                          bgcolor: 'rgba(108, 99, 255, 0.08)',
                          '&:hover': { bgcolor: 'rgba(108, 99, 255, 0.14)' },
                        },
                      }}
                    >
                      <TableCell sx={{ px: 1.5, textAlign: 'center' }}>
                        <Checkbox
                          size="small"
                          checked={checked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSong(song)}
                        />
                      </TableCell>

                      <TableCell>
                        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                          <Avatar
                            src={song.imageUrl}
                            variant="rounded"
                            sx={{
                              width: 38,
                              height: 38,
                              borderRadius: 1.5,
                              bgcolor: 'rgba(108, 99, 255, 0.15)',
                              flexShrink: 0,
                            }}
                          >
                            <MusicNoteIcon fontSize="small" />
                          </Avatar>
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <Typography variant="body2" fontWeight={700} noWrap>
                                {song.title || t('adminPortal.songPicker.untitled', 'Không tiêu đề')}
                              </Typography>
                              {song.isPremium && (
                                <Tooltip title={t('adminPortal.songPicker.premiumSong', 'Bài hát Premium')}>
                                  <PremiumIcon sx={{ fontSize: 15, color: '#ff9800', flexShrink: 0 }} />
                                </Tooltip>
                              )}
                              {song.isPublic === false && (
                                <Tooltip title={t('adminPortal.songPicker.privateSong', 'Đang ở chế độ riêng tư')}>
                                  <PrivateIcon sx={{ fontSize: 15, color: 'text.disabled', flexShrink: 0 }} />
                                </Tooltip>
                              )}
                            </Stack>
                          </Box>
                        </Stack>
                      </TableCell>

                      <TableCell>
                        <Typography
                          variant="body2"
                          color={artistText ? 'text.secondary' : 'text.disabled'}
                          fontWeight={500}
                          noWrap
                        >
                          {artistText || t('adminPortal.songPicker.unknownArtist', 'Chưa rõ nghệ sĩ')}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        {topicList.length > 0 ? (
                          <Stack direction="row" spacing={0.5} sx={{ overflow: 'hidden' }}>
                            {topicList.slice(0, 2).map((topic) => (
                              <Chip
                                key={topic._id || topic.name}
                                label={topic.name || t('adminPortal.songPicker.topicLabel', 'Chủ đề')}
                                size="small"
                                variant="outlined"
                                sx={{ height: 22, fontSize: '0.72rem', borderRadius: 1 }}
                              />
                            ))}
                            {topicList.length > 2 && (
                              <Chip
                                label={`+${topicList.length - 2}`}
                                size="small"
                                sx={{ height: 22, fontSize: '0.72rem', borderRadius: 1 }}
                              />
                            )}
                          </Stack>
                        ) : (
                          <Typography variant="caption" color="text.disabled">
                            —
                          </Typography>
                        )}
                      </TableCell>

                      <TableCell align="right" sx={{ pr: 3 }}>
                        <Typography variant="body2" fontWeight={600} color="text.secondary" noWrap>
                          {Number(song.playCount || 0).toLocaleString()} {t('adminPortal.songPicker.playsUnit', 'lượt')} · {formatDuration(song.duration)}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>

      {/* Footer */}
      <DialogActions
        sx={{
          px: 3,
          py: 1.5,
          borderTop: '1px solid',
          borderColor: 'divider',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          {activeTab === 'all' ? (
            <EnhancedPagination
              count={totalSongs}
              page={page}
              rowsPerPage={rowsPerPage}
              rowsPerPageOptions={[10, 20, 50]}
              onPageChange={(_, newPage) => setPage(newPage)}
              onRowsPerPageChange={(e) => {
                setRowsPerPage(parseInt(e.target.value, 10));
                setPage(0);
              }}
              itemLabel="bài hát"
              sx={{ border: 0, p: 0 }}
            />
          ) : (
            <Typography variant="body2" color="text.secondary" fontWeight={600}>
              {t('adminPortal.songPicker.showingSelected', { displayed: displayedRows.length, total: selectedSongIds.length, defaultValue: 'Đang hiển thị {{displayed}} / {{total}} bài hát đã chọn' })}
            </Typography>
          )}
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center">
          {selectedSongIds.length > 0 && (
            <Button
              color="error"
              variant="text"
              size="small"
              onClick={() => onChangeSelectedIds([])}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              {t('adminPortal.songPicker.deselectAll', 'Bỏ chọn tất cả')}
            </Button>
          )}
          <Button
            onClick={onClose}
            variant="contained"
            sx={{
              borderRadius: 2,
              fontWeight: 700,
              px: 3,
              textTransform: 'none',
            }}
          >
            {t('adminPortal.songPicker.doneWithCount', { count: selectedSongIds.length, defaultValue: 'Xong ({{count}} bài)' })}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

export default SongPickerDialog;
