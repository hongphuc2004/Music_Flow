import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Stack,
  Typography,
  Pagination,
  Select,
  MenuItem,
  TextField,
  IconButton,
  Tooltip,
} from '@mui/material';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';

/**
 * EnhancedPagination — Bảng phân trang số hiện đại kết hợp Quick Jump
 * 
 * Thay thế TablePagination mặc định:
 * - Hiển thị số lượng rõ ràng (ví dụ: "Hiển thị 1 - 10 trên 668 bài hát").
 * - Thanh nút số trực quan [1] [2] [3] ... [67] với nút Trang đầu (⏮) / Trang cuối (⏭).
 * - Dropdown chọn số dòng hiển thị (10, 25, 50, 100).
 * - Ô "Đến trang: [ 35 ] ↵" giúp nhảy ngay tới trang bất kỳ mà không cần click nhiều lần.
 * 
 * @param {Object} props
 * @param {number} props.count - Tổng số lượng bản ghi (ví dụ 668)
 * @param {number} props.page - Trang hiện tại (0-indexed, 0 = trang 1)
 * @param {number} props.rowsPerPage - Số dòng trên mỗi trang (ví dụ 10)
 * @param {Function} props.onPageChange - Callback (event, newPage) với newPage là 0-indexed
 * @param {Function} props.onRowsPerPageChange - Callback (event) khi đổi số dòng
 * @param {number[]} [props.rowsPerPageOptions=[10, 25, 50, 100]] - Các mức chọn số dòng
 * @param {string} [props.itemLabel="mục"] - Tên đơn vị hiển thị (ví dụ "bài hát", "tài khoản")
 * @param {boolean} [props.showQuickJump=true] - Cho phép bật/tắt ô nhảy trang nhanh
 * @param {boolean} [props.showFirstLast=true] - Hiển thị nút nhảy về trang đầu và trang cuối
 * @param {number} [props.siblingCount=1] - Số lượng trang lân cận hiển thị quanh trang hiện tại
 * @param {Object} [props.sx] - Custom style MUI
 */
export default function EnhancedPagination({
  count = 0,
  page = 0,
  rowsPerPage = 10,
  onPageChange = () => {},
  onRowsPerPageChange = () => {},
  rowsPerPageOptions = [10, 25, 50, 100],
  itemLabel,
  showQuickJump = true,
  showFirstLast = true,
  siblingCount = 1,
  sx = {},
}) {
  const { t } = useTranslation();
  const labelMap = {
    'bài hát': t('pagination.songs'),
    'tài khoản': t('pagination.accounts'),
    'quảng cáo': t('pagination.ads'),
    'playlist': t('pagination.playlists'),
    'chủ đề': t('pagination.topics'),
    'giao dịch': t('pagination.transactions'),
    'thuê bao': t('pagination.subscriptions'),
    'mục': t('pagination.item'),
  };
  const normalizedKey = typeof itemLabel === 'string' ? itemLabel.trim().toLowerCase() : '';
  const label = (normalizedKey && labelMap[normalizedKey]) || itemLabel || t('pagination.item');
  const [jumpPage, setJumpPage] = useState('');

  const totalPages = Math.max(1, Math.ceil(count / rowsPerPage));
  const currentPage = page + 1; // Convert 0-indexed to 1-indexed for display

  const fromItem = count === 0 ? 0 : page * rowsPerPage + 1;
  const toItem = Math.min(count, (page + 1) * rowsPerPage);

  const handlePaginationChange = (event, value) => {
    onPageChange(event, value - 1);
  };

  const handleJumpSubmit = (e) => {
    e.preventDefault();
    const target = parseInt(jumpPage, 10);
    if (!isNaN(target)) {
      const clamped = Math.max(1, Math.min(totalPages, target));
      onPageChange(null, clamped - 1);
      setJumpPage('');
    }
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: { xs: 1.8, md: 2 },
        py: 1.5,
        px: { xs: 1.5, sm: 2.5 },
        bgcolor: 'rgba(15, 23, 42, 0.45)',
        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '0 0 16px 16px',
        ...sx,
      }}
    >
      {/* ── 1. CỤM TRÁI: THỐNG KÊ SỐ LƯỢNG ── */}
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            px: 1.4,
            py: 0.6,
            borderRadius: 2,
            bgcolor: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <Typography variant="body2" sx={{ fontSize: '0.82rem', color: 'rgba(255, 255, 255, 0.7)' }}>
            {t('pagination.showing')}{' '}
            <Typography component="span" sx={{ fontWeight: 800, color: '#00e5ff', fontSize: '0.84rem' }}>
              {fromItem} – {toItem}
            </Typography>{' '}
            {t('pagination.of')}{' '}
            <Typography component="span" sx={{ fontWeight: 800, color: '#fff', fontSize: '0.84rem' }}>
              {count.toLocaleString()}
            </Typography>{' '}
            {label}
          </Typography>
        </Box>
      </Stack>

      {/* ── 2. CỤM GIỮA: THANH SỐ TRANG NỔI BẬT ── */}
      <Pagination
        count={totalPages}
        page={currentPage}
        onChange={handlePaginationChange}
        showFirstButton={showFirstLast}
        showLastButton={showFirstLast}
        siblingCount={siblingCount}
        shape="rounded"
        size="small"
        sx={{
          '& .MuiPaginationItem-root': {
            color: 'rgba(255, 255, 255, 0.75)',
            fontWeight: 600,
            fontSize: '0.8rem',
            borderRadius: 1.8,
            minWidth: 32,
            height: 32,
            margin: '0 2px',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            bgcolor: 'rgba(255, 255, 255, 0.03)',
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            '&:hover': {
              bgcolor: 'rgba(108, 99, 255, 0.2)',
              borderColor: 'rgba(108, 99, 255, 0.5)',
              color: '#fff',
              transform: 'translateY(-1px)',
            },
            '&.Mui-selected': {
              backgroundImage: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
              color: '#fff',
              fontWeight: 800,
              borderColor: 'transparent',
              boxShadow: '0 4px 12px rgba(108, 99, 255, 0.45)',
              '&:hover': {
                backgroundImage: 'linear-gradient(135deg, #7c74ff 0%, #1ad2ea 100%)',
                boxShadow: '0 6px 16px rgba(108, 99, 255, 0.6)',
              },
            },
            '&.Mui-disabled': {
              opacity: 0.25,
              borderColor: 'transparent',
            },
          },
          '& .MuiPaginationItem-ellipsis': {
            border: 'none',
            bgcolor: 'transparent',
            color: 'rgba(255, 255, 255, 0.4)',
          },
        }}
      />

      {/* ── 3. CỤM PHẢI: CHỌN SỐ DÒNG & NHẢY TRANG NHANH ── */}
      <Stack
        direction="row"
        spacing={1.5}
        alignItems="center"
        sx={{
          flexShrink: 0,
          flexWrap: 'wrap',
          justifyContent: { xs: 'center', md: 'flex-end' },
        }}
      >
        {/* Dropdown số dòng trên mỗi trang */}
        <Select
          size="small"
          value={rowsPerPage}
          onChange={onRowsPerPageChange}
          sx={{
            height: 32,
            fontSize: '0.8rem',
            fontWeight: 600,
            color: '#fff',
            bgcolor: 'rgba(255, 255, 255, 0.04)',
            borderRadius: 1.8,
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: 'rgba(255, 255, 255, 0.1)',
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: '#6c63ff',
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: '#00bcd4',
            },
            '& .MuiSelect-icon': {
              color: 'rgba(255, 255, 255, 0.6)',
            },
          }}
          MenuProps={{
            PaperProps: {
              sx: {
                bgcolor: '#0f172a',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#fff',
                borderRadius: 2,
                boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
              },
            },
          }}
        >
          {rowsPerPageOptions.map((opt) => (
            <MenuItem key={opt} value={opt} sx={{ fontSize: '0.8rem' }}>
              {opt} {t('pagination.rowsPerPage')}
            </MenuItem>
          ))}
        </Select>

        {/* Ô nhảy trang nhanh (Quick Jump) */}
        {showQuickJump && totalPages > 1 && (
          <Box
            component="form"
            onSubmit={handleJumpSubmit}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.6,
              bgcolor: 'rgba(255, 255, 255, 0.04)',
              px: 1,
              py: 0.2,
              borderRadius: 1.8,
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Typography variant="caption" sx={{ color: 'rgba(255, 255, 255, 0.65)', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
              {t('pagination.goTo')}
            </Typography>
            <TextField
              size="small"
              value={jumpPage}
              onChange={(e) => setJumpPage(e.target.value)}
              placeholder={`${currentPage}/${totalPages}`}
              type="number"
              inputProps={{
                min: 1,
                max: totalPages,
                style: {
                  textAlign: 'center',
                  padding: '3px 4px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  width: '42px',
                },
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  height: 26,
                  color: '#fff',
                  borderRadius: 1.2,
                  bgcolor: 'rgba(0,0,0,0.2)',
                  '& fieldset': { borderColor: 'rgba(255, 255, 255, 0.15)' },
                  '&:hover fieldset': { borderColor: '#6c63ff' },
                  '&.Mui-focused fieldset': { borderColor: '#00bcd4' },
                },
              }}
            />
            <Tooltip title={t('pagination.quickJumpTooltip', { totalPages })} arrow>
              <span>
                <IconButton
                  size="small"
                  type="submit"
                  disabled={!jumpPage}
                  sx={{
                    width: 26,
                    height: 26,
                    bgcolor: jumpPage ? 'rgba(108, 99, 255, 0.25)' : 'transparent',
                    color: jumpPage ? '#00e5ff' : 'rgba(255, 255, 255, 0.25)',
                    border: jumpPage ? '1px solid rgba(0, 229, 255, 0.4)' : '1px solid transparent',
                    transition: 'all 0.2s ease',
                    '&:hover': {
                      bgcolor: 'rgba(108, 99, 255, 0.4)',
                      color: '#00e5ff',
                      transform: 'scale(1.08)',
                    },
                  }}
                >
                  <ArrowForwardRoundedIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </span>
            </Tooltip>
          </Box>
        )}
      </Stack>
    </Box>
  );
}

