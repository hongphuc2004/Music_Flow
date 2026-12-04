import React, { useState } from 'react';
import {
  IconButton,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography,
  Box,
} from '@mui/material';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { useLanguage } from '../../../context/LanguageContext';
import useAppToast from '../js/useAppToast';

export default function LanguageSelectButton({ sx = {} }) {
  const { language, setLanguage, t } = useLanguage();
  const { showToast } = useAppToast();
  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);

  const handleClick = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleSelect = (langCode) => {
    if (langCode !== language) {
      setLanguage(langCode);
      const msg = langCode === 'vi' 
        ? t('language.switchedVi', 'Đã chuyển sang Tiếng Việt') 
        : t('language.switchedEn', 'Switched to English');
      if (showToast) {
        showToast({
          severity: 'info',
          title: t('language.select', 'Ngôn ngữ hiển thị'),
          message: msg,
        });
      }
    }
    handleClose();
  };

  const languages = [
    { code: 'vi', label: t('language.vi', 'Tiếng Việt'), flag: '🇻🇳', desc: t('language.defaultBadge', 'Mặc định') },
    { code: 'en', label: t('language.en', 'English'), flag: '🇬🇧', desc: t('language.globalBadge', 'Global') },
  ];

  const currentLang = languages.find((l) => l.code === language) || languages[0];

  return (
    <>
      <Tooltip title={`${t('language.select', 'Ngôn ngữ')}: ${currentLang.label}`}>
        <IconButton
          onClick={handleClick}
          sx={{
            width: 42,
            height: 42,
            borderRadius: '13px',
            bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)'),
            border: '1px solid',
            borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.12)'),
            boxShadow: (theme) => (theme.palette.mode === 'dark' ? '0 4px 12px rgba(0, 0, 0, 0.2)' : '0 2px 8px rgba(0, 0, 0, 0.06)'),
            color: (theme) => (theme.palette.mode === 'dark' ? '#00e5ff' : '#0284c7'),
            transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative',
            '&:hover': {
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)'),
              borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)'),
              transform: 'translateY(-1px)',
            },
            '&:active': {
              transform: 'scale(0.94)',
            },
            ...sx,
          }}
        >
          <LanguageRoundedIcon sx={{ fontSize: 20 }} />
          <Box
            sx={{
              position: 'absolute',
              bottom: 4,
              right: 4,
              fontSize: '10px',
              lineHeight: 1,
            }}
          >
            {currentLang.flag}
          </Box>
        </IconButton>
      </Tooltip>

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1.5,
              minWidth: 180,
              borderRadius: '16px',
              backdropFilter: 'blur(20px)',
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(16, 22, 40, 0.95)' : 'rgba(255, 255, 255, 0.98)'),
              border: '1px solid',
              borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)'),
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.35)',
              p: 0.5,
            },
          },
        }}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', color: 'text.secondary', letterSpacing: 0.8 }}>
            {t('language.select', 'Ngôn ngữ hiển thị')}
          </Typography>
        </Box>

        {languages.map((item) => {
          const isSelected = item.code === language;
          return (
            <MenuItem
              key={item.code}
              onClick={() => handleSelect(item.code)}
              selected={isSelected}
              sx={{
                borderRadius: '10px',
                py: 1,
                px: 1.5,
                my: 0.25,
                '&.Mui-selected': {
                  bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(99, 102, 241, 0.2)' : 'rgba(99, 102, 241, 0.1)'),
                  '&:hover': {
                    bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(99, 102, 241, 0.28)' : 'rgba(99, 102, 241, 0.16)'),
                  },
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 32, fontSize: '1.25rem' }}>
                {item.flag}
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                secondary={item.desc}
                primaryTypographyProps={{ fontSize: 13.5, fontWeight: isSelected ? 800 : 600 }}
                secondaryTypographyProps={{ fontSize: 11 }}
              />
              {isSelected && (
                <CheckRoundedIcon sx={{ fontSize: 18, color: '#6366f1', ml: 1 }} />
              )}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
