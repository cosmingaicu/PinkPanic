import React, { useState } from 'react';
import { Box, Container, Typography, Button, Stack } from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import Navbar from './Navbar';
import { AuthDialog, AuthFormData } from './AuthDialog';

// PINK PANIC · Guard: pagina de start (fără secțiunea de articole din FallGuard).
const Landing: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [formData, setFormData] = useState<AuthFormData>({ email: '', phone: '' });

  const handleLogin = () => {
    setIsLoginOpen(false);
    navigate('/dashboard');
  };
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setFormData({ ...formData, [e.target.name]: e.target.value });

  return (
    <Box sx={{ minHeight: '100vh', background: 'radial-gradient(1200px 700px at 50% 0%, #2a1340 0%, #0f0b1a 60%)', color: '#f4f0ff' }}>
      <Navbar />
      <Container maxWidth="md" sx={{ minHeight: 'calc(100vh - 72px)', display: 'flex', alignItems: 'center' }}>
        <Box sx={{ textAlign: 'center', mx: 'auto' }}>
          <Typography variant="h1" sx={{ fontSize: { xs: '2.5rem', md: '4rem' }, fontWeight: 800, letterSpacing: '-0.02em', mb: 2 }}>
            PINK <Box component="span" sx={{ color: '#ff4fa3' }}>PANIC</Box> Guard
          </Typography>
          <Typography sx={{ fontSize: { xs: '1.1rem', md: '1.35rem' }, color: '#cbbfe6', mb: 5, lineHeight: 1.5 }}>
            Telefonul simte când cineva cade în mulțime și cere ajutor singur.
            Trei surse de SOS într-un singur loc: aplicație, camere și senzori.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="center">
            {!isAuthenticated && (
              <Button variant="contained" size="large" onClick={() => setIsLoginOpen(true)}
                sx={{ bgcolor: '#ff4fa3', color: '#fff', textTransform: 'none', px: 6, py: 1.75, fontSize: '1.1rem', fontWeight: 700, borderRadius: '14px', '&:hover': { bgcolor: '#ff62ad' } }}>
                Intră în cont
              </Button>
            )}
            <Button variant="outlined" size="large" href="/" sx={{ borderColor: '#ffffff44', color: '#fff', textTransform: 'none', px: 6, py: 1.75, fontSize: '1.1rem', borderRadius: '14px' }}>
              Deschide harta festivalului
            </Button>
          </Stack>
        </Box>
      </Container>
      <AuthDialog open={isLoginOpen} onClose={() => setIsLoginOpen(false)} title="Intră în PINK PANIC Guard"
        onSubmit={handleLogin} formData={formData} onInputChange={handleInputChange} />
    </Box>
  );
};

export default Landing;
