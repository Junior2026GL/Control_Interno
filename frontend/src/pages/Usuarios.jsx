import { useEffect, useState, useContext } from 'react';
import {
  FiPlus, FiSearch, FiEdit2, FiUserX, FiUserCheck,
  FiX, FiUser, FiMail, FiLock, FiUnlock, FiShield, FiAtSign, FiKey, FiCheck,
  FiEye, FiEyeOff, FiUsers, FiFilter, FiBriefcase, FiMapPin, FiUserPlus, FiPhone,
  FiActivity, FiLogOut,
} from 'react-icons/fi';

// ── Password strength ─────────────────────────────────────────
function calcPassStrength(pass) {
  if (!pass) return { score: 0, label: '', color: '' };
  let score = 0;
  if (pass.length >= 8)  score++;
  if (pass.length >= 12) score++;
  if (/[A-Z]/.test(pass)) score++;
  if (/[0-9]/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;
  if (score <= 1) return { score, label: 'Muy débil', color: '#ef4444' };
  if (score === 2) return { score, label: 'Débil',     color: '#f97316' };
  if (score === 3) return { score, label: 'Regular',   color: '#eab308' };
  if (score === 4) return { score, label: 'Fuerte',    color: '#22c55e' };
  return             { score, label: 'Muy fuerte', color: '#10b981' };
}
import api from '../api/axios';
import Navbar from '../components/Navbar';
import { AuthContext } from '../context/AuthContext';
import './Usuarios.css';

const ROLES = ['SUPER_ADMIN', 'ADMIN', 'ASISTENTE'];

const MODULOS_LABELS = {
  'caja':                    'Caja Chica',
  'usuarios':                'Gestión de Usuarios',
  'base-datos':              'Base de Datos',
  'autorizaciones':          'Autorizaciones de Pago',
  'asistente-ia':            'Asistente IA',
  'diputados':               'Diputados',
  'viaticos':                'Viáticos Internacionales',
  'reportes-presupuesto':    'Reportes Presupuesto',
  'presupuesto':             'Presupuesto Social',
  'presupuesto-social':      'Presupuesto Social',
  'busqueda-ayudas':         'Consulta de Ayudas',
  'constancia-transferencia':'Constancia Transferencia',
  'bodegas':                 'Entrega de Canastas',
  'fardos-confites':         'Entrega de Fardos de Confites',
  'ayudas':                  'Ayudas',
  'ayudas_alcaldias':        'Ayudas Alcaldías',
  'mapa-alcaldias':          'Mapa Alcaldías',
  'alcaldes':                'Alcaldes Municipales',
  'proveedores':             'Base de Datos Proveedores',
  'checklist':               'Check List Expedientes',
  'orden-checklist':         'Órdenes de Checklist',
  'sap-transferencia':       'SAP Transferencia',
  'orden-sap-transferencia': 'Órdenes de SAP Transferencia',
  'sap-solo-propios':        'SAP Transferencia: ver solo los propios (restricción)',
  'ordenes-pago':            'Órdenes de Pago',
  'imprimir-firma':          'Imprimir Firma',
  'constancias':             'Constancias',
  'censo':                   'Censo',
  'chat':                    'Asistente IA (Chat)',
  'cumpleanos-diputados':    'Cumpleaños de Diputados',
  'difusion-whatsapp':       'Mensajes por WhatsApp',
  'estado-liquidacion':      'Estado de Liquidación',
  'fardos-confites':         'Entrega de Fardos de Confites',
  'viaticos-seguridad':      'Viáticos Nacionales Individual',
  'viaticos-reportes':       'Estadísticas y Reportes de Viáticos',
};

const ROL_META = {
  SUPER_ADMIN: { label: 'Super Admin',  color: '#7c3aed', bg: '#f3f0ff' },
  ADMIN:       { label: 'Administrador', color: '#2563eb', bg: '#eff6ff' },
  ASISTENTE:   { label: 'Asistente',    color: '#059669', bg: '#ecfdf5' },
};

const EMPTY_FORM = { nombre: '', username: '', email: '', telefono: '', password: '', confirmPassword: '', rol: 'ASISTENTE', cargo: '', dependencia: '' };

const EMAIL_REGEX    = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;

function clientValidate(form, isCreate) {
  const nombre = form.nombre.trim();
  const username = form.username.trim();
  const email = form.email.trim();
  const pass = form.password;

  if (!nombre || nombre.length < 2) return 'El nombre debe tener al menos 2 caracteres.';
  if (!USERNAME_REGEX.test(username)) return 'El username solo puede tener letras, n\u00fameros y gui\u00f3n bajo (3-30 caracteres).';
  if (!EMAIL_REGEX.test(email)) return 'El correo electr\u00f3nico no tiene un formato v\u00e1lido.';
  if (isCreate) {
    if (!pass || pass.length < 8) return 'La contrase\u00f1a debe tener al menos 8 caracteres.';
    if (!/[A-Z]/.test(pass)) return 'La contrase\u00f1a debe incluir al menos una letra may\u00fascula.';
    if (!/[0-9]/.test(pass)) return 'La contrase\u00f1a debe incluir al menos un n\u00famero.';
    if (pass !== form.confirmPassword) return 'Las contrase\u00f1as no coinciden.';
  } else if (pass.trim()) {
    if (pass.length < 8) return 'La contrase\u00f1a debe tener al menos 8 caracteres.';
    if (!/[A-Z]/.test(pass)) return 'La contrase\u00f1a debe incluir al menos una letra may\u00fascula.';
    if (!/[0-9]/.test(pass)) return 'La contrase\u00f1a debe incluir al menos un n\u00famero.';
  }
  return null;
}

function getRolesParaSelector(miRol) {
  if (miRol === 'SUPER_ADMIN') return ROLES;
  return ROLES.filter(r => r !== 'SUPER_ADMIN');
}

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem('token')}` };
}

export default function Usuarios() {
  const { user: me } = useContext(AuthContext);
  const [users, setUsers]       = useState([]);
  const [search, setSearch]     = useState('');
  const [loading, setLoading]   = useState(true);
  const [modal, setModal]       = useState(null);   // null | 'create' | 'edit'
  const [selected, setSelected] = useState(null);   // user being edited
  const [form, setForm]         = useState(EMPTY_FORM);
  const [formErr, setFormErr]   = useState('');
  const [saving, setSaving]     = useState(false);
  const [confirm, setConfirm]   = useState(null);   // user to toggle active
  const [showModalPass, setShowModalPass]       = useState(false);
  const [showConfirmPass, setShowConfirmPass]   = useState(false);
  const [permsUser, setPermsUser]     = useState(null);  // user whose modules we edit
  const [allModulos, setAllModulos]   = useState([]);    // all available modules
  const [selectedMods, setSelectedMods] = useState(new Set());
  const [permsSaving, setPermsSaving] = useState(false);
  const [toast, setToast]             = useState(null);
  const [filterRol, setFilterRol]     = useState('ALL');
  const [filterActivo, setFilterActivo] = useState('ALL');
  const [unlockTarget, setUnlockTarget] = useState(null);
  const [activeTab, setActiveTab]       = useState('usuarios'); // 'usuarios' | 'sesiones'
  const [sesiones, setSesiones]         = useState([]);
  const [loadingSesiones, setLoadingSesiones] = useState(false);
  const [sesionConfirm, setSesionConfirm] = useState(null); // { tokenId, nombre }

  const showToast = (msg, type = 'error') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };
  // ── fetch ────────────────────────────────────────────────
  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await api.get('/users', { headers: authHeaders() });
      setUsers(res.data);
    } catch {
      showToast('Error al cargar los datos. Intente de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchUsers(); }, []);

  // ── filtered list ─────────────────────────────────────────
  const stats = {
    total:      users.length,
    admins:     users.filter(u => u.rol === 'ADMIN' && u.activo).length,
    asistentes: users.filter(u => u.rol === 'ASISTENTE' && u.activo).length,
    inactivos:  users.filter(u => !u.activo).length,
  };

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    const matchSearch = !q
      || u.nombre.toLowerCase().includes(q)
      || u.username.toLowerCase().includes(q)
      || u.email.toLowerCase().includes(q);
    const matchRol    = filterRol === 'ALL'    || u.rol === filterRol;
    const matchActivo = filterActivo === 'ALL'
      || (filterActivo === 'activo' ? u.activo : !u.activo);
    return matchSearch && matchRol && matchActivo;
  });

  // ── open modals ───────────────────────────────────────────
  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormErr('');
    setShowModalPass(false);
    setShowConfirmPass(false);
    setModal('create');
  };

  const openEdit = (u) => {
    setSelected(u);
    setForm({ nombre: u.nombre, username: u.username, email: u.email, telefono: u.telefono || '', password: '', confirmPassword: '', rol: u.rol, cargo: u.cargo || '', dependencia: u.dependencia || '' });
    setFormErr('');
    setShowModalPass(false);
    setShowConfirmPass(false);
    setModal('edit');
  };

  const closeModal = () => { setModal(null); setSelected(null); };

  // ── permissions ───────────────────────────────────────────
  const openPerms = async (u) => {
    try {
      const [allRes, userRes] = await Promise.all([
        api.get('/modulos', { headers: authHeaders() }),
        api.get(`/modulos/usuario/${u.id}`, { headers: authHeaders() }),
      ]);
      setAllModulos(allRes.data);
      setSelectedMods(new Set(userRes.data));
      setPermsUser(u);
    } catch {
      showToast('Error al cargar módulos.');
    }
  };

  const toggleMod = (clave) => {
    setSelectedMods(prev => {
      const next = new Set(prev);
      next.has(clave) ? next.delete(clave) : next.add(clave);
      return next;
    });
  };

  const savePerms = async () => {
    setPermsSaving(true);
    try {
      await api.put(
        `/modulos/usuario/${permsUser.id}`,
        { modulos: [...selectedMods] },
        { headers: authHeaders() }
      );
      setPermsUser(null);
      showToast('Módulos guardados correctamente.', 'ok');
    } catch {
      showToast('Error al guardar módulos.');
    } finally {
      setPermsSaving(false);
    }
  };

  // ── save ──────────────────────────────────────────────────
  const handleSave = async (e) => {
    e.preventDefault();
    setFormErr('');

    const validErr = clientValidate(form, modal === 'create');
    if (validErr) { setFormErr(validErr); return; }

    setSaving(true);
    try {
      if (modal === 'create') {
        const { confirmPassword, ...payload } = form;
        await api.post('/users', payload, { headers: authHeaders() });
        showToast('Usuario creado correctamente.', 'ok');
      } else {
        const { confirmPassword, ...payload } = form;
        if (!payload.password) delete payload.password;
        await api.put(`/users/${selected.id}`, payload, { headers: authHeaders() });
        showToast('Usuario actualizado correctamente.', 'ok');
      }
      closeModal();
      fetchUsers();
    } catch (err) {
      const msg = err.response?.data?.message || 'Error al guardar. Intente de nuevo.';
      setFormErr(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ── unlock account ──────────────────────────────────────────
  const handleUnlock = async (u) => {
    try {
      await api.post(`/users/${u.id}/unlock`, {}, { headers: authHeaders() });
      setUnlockTarget(null);
      fetchUsers();
      showToast(`${u.nombre} desbloqueado correctamente.`, 'ok');
    } catch (err) {
      showToast(err.response?.data?.message || 'Error al desbloquear.');
    }
  };

  // ── toggle activo ─────────────────────────────────────────
  const handleToggle = async (u) => {
    try {
      if (u.activo) {
        await api.delete(`/users/${u.id}`, { headers: authHeaders() });
      } else {
        await api.put(`/users/${u.id}`,
          { nombre: u.nombre, username: u.username, email: u.email, rol: u.rol, activo: 1 },
          { headers: authHeaders() }
        );
      }
      setConfirm(null);
      fetchUsers();
      showToast(u.activo ? `${u.nombre} desactivado.` : `${u.nombre} activado.`, u.activo ? 'warn' : 'ok');
    } catch (err) {
      showToast(err.response?.data?.message || 'Error al cambiar estado.');
    }
  };

  // ── sesiones activas ─────────────────────────────────────
  const fetchSesiones = async () => {
    setLoadingSesiones(true);
    try {
      const res = await api.get('/users/sesiones-activas', { headers: authHeaders() });
      setSesiones(res.data);
    } catch {
      showToast('Error al cargar sesiones activas.');
    } finally {
      setLoadingSesiones(false);
    }
  };

  const handleCerrarSesion = async (tokenId, nombre) => {
    setSesionConfirm({ tokenId, nombre });
  };

  const confirmarCerrarSesion = async () => {
    if (!sesionConfirm) return;
    const { tokenId, nombre } = sesionConfirm;
    setSesionConfirm(null);
    try {
      await api.delete(`/users/sesiones-activas/${tokenId}`, { headers: authHeaders() });
      showToast(`Sesión de ${nombre} cerrada.`, 'ok');
      fetchSesiones();
    } catch {
      showToast('Error al cerrar la sesión.');
    }
  };

  // ── render ────────────────────────────────────────────────
  return (
    <div className="page-shell">
      <Navbar />

      <div className="page-content" style={{ maxWidth: 1200 }}>
        {/* ── Header ── */}
        <div className="usr-page-header">
          <div className="usr-page-header-left">
            <div className="usr-page-header-icon"><FiUsers size={22} /></div>
            <div>
              <h1>Gestión de Usuarios</h1>
              <p>{users.length} usuario{users.length !== 1 ? 's' : ''} registrado{users.length !== 1 ? 's' : ''}</p>
            </div>
          </div>
          <button className="btn-primary" onClick={openCreate}>
            <FiPlus size={16} /> Nuevo Usuario
          </button>
        </div>

        {/* ── Tabs ── */}
        {me?.rol === 'SUPER_ADMIN' && (
          <div className="usr-tabs">
            <button
              className={`usr-tab${activeTab === 'usuarios' ? ' usr-tab--active' : ''}`}
              onClick={() => setActiveTab('usuarios')}
            >
              <FiUsers size={15} /> Usuarios
            </button>
            <button
              className={`usr-tab${activeTab === 'sesiones' ? ' usr-tab--active' : ''}`}
              onClick={() => { setActiveTab('sesiones'); fetchSesiones(); }}
            >
              <FiActivity size={15} /> Sesiones Activas
              {sesiones.length > 0 && <span className="usr-tab-badge">{sesiones.length}</span>}
            </button>
          </div>
        )}

        {/* ── Stats + Toolbar + Table (solo pestaña usuarios) ── */}
        {activeTab === 'usuarios' && (<>
        <div className="usr-stats">
          <div className="usr-stat-card">
            <span className="usr-stat-value">{stats.total}</span>
            <span className="usr-stat-label">Total</span>
          </div>
          <div className="usr-stat-card admin">
            <span className="usr-stat-value">{stats.admins}</span>
            <span className="usr-stat-label">Administradores</span>
          </div>
          <div className="usr-stat-card asistente">
            <span className="usr-stat-value">{stats.asistentes}</span>
            <span className="usr-stat-label">Asistentes</span>
          </div>
          <div className="usr-stat-card inactivo">
            <span className="usr-stat-value">{stats.inactivos}</span>
            <span className="usr-stat-label">Inactivos</span>
          </div>
        </div>

        {/* ── Toolbar ── */}
        <div className="usr-toolbar">
          <div className="usr-search-wrap">
            <FiSearch className="usr-search-icon" size={15} />
            <input
              className="usr-search"
              placeholder="Buscar por nombre, usuario o correo…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button className="usr-search-clear" onClick={() => setSearch('')}>
                <FiX size={13} />
              </button>
            )}
          </div>

          <div className="usr-toolbar-filters">
            <FiFilter size={13} style={{ color: '#8a99aa', flexShrink: 0 }} />
            {['ALL', 'SUPER_ADMIN', 'ADMIN', 'ASISTENTE'].map(r => (
              <button
                key={r}
                className={`usr-filter-btn${filterRol === r ? ' active' : ''}`}
                onClick={() => setFilterRol(r)}
              >
                {r === 'ALL' ? 'Todos' : ROL_META[r]?.label || r}
              </button>
            ))}
            <div className="usr-filter-sep" />
            <select
              className="usr-filter-select"
              value={filterActivo}
              onChange={e => setFilterActivo(e.target.value)}
            >
              <option value="ALL">Todos los estados</option>
              <option value="activo">Activos</option>
              <option value="inactivo">Inactivos</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="usr-table-wrap">
          {loading ? (
            <div className="usr-empty">Cargando usuarios…</div>
          ) : filtered.length === 0 ? (
            <div className="usr-empty">No se encontraron usuarios.</div>
          ) : (
            <table className="usr-table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Username</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(u => {
                  const meta = ROL_META[u.rol] || ROL_META.ASISTENTE;
                  return (
                    <tr key={u.id} className={!u.activo ? 'row-inactive' : ''}>
                      <td>
                        <div className="usr-name-cell">
                          <div className="usr-avatar" style={{ background: meta.bg, color: meta.color }}>
                            {u.nombre.charAt(0).toUpperCase()}
                          </div>
                          <div className="usr-name-cell-info">
                            <span className="usr-name-cell-name">{u.nombre}</span>
                            <span className="usr-name-cell-email">{u.email}</span>
                          </div>
                        </div>
                      </td>
                      <td><span className="usr-username">@{u.username}</span></td>
                      <td>
                        <span className="usr-role-badge" style={{ color: meta.color, background: meta.bg }}>
                          {meta.label}
                        </span>
                      </td>
                      <td>
                        <div className="usr-status-cell">
                          <span className={`usr-status ${u.activo ? 'active' : 'inactive'}`}>
                            {u.activo ? 'Activo' : 'Inactivo'}
                          </span>
                          {!!u.bloqueado && (
                            <span className="usr-status blocked">Bloqueado</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="usr-actions">
                          <button
                            className="action-btn edit"
                            title="Editar usuario"
                            onClick={() => openEdit(u)}
                          >
                            <FiEdit2 size={15} />
                          </button>
                          {u.rol !== 'SUPER_ADMIN' && (
                            <button
                              className="action-btn perms"
                              title="Asignar módulos"
                              onClick={() => openPerms(u)}
                            >
                              <FiKey size={15} />
                            </button>
                          )}
                          {u.id !== me?.id && (
                            <button
                              className={`action-btn ${u.activo ? 'deactivate' : 'activate'}`}
                              title={u.activo ? 'Desactivar usuario' : 'Activar usuario'}
                              onClick={() => setConfirm(u)}
                            >
                              {u.activo ? <FiUserX size={15} /> : <FiUserCheck size={15} />}
                            </button>
                          )}
                          {me?.rol === 'SUPER_ADMIN' && !!u.bloqueado && (
                            <button
                              className="action-btn unlock"
                              title="Desbloquear cuenta"
                              onClick={() => setUnlockTarget(u)}
                            >
                              <FiUnlock size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        </>)}

        {/* ── Sesiones Activas ── */}
        {activeTab === 'sesiones' && (
          <div className="usr-sesiones-wrap">
            <div className="usr-sesiones-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
                  Sesiones activas ahora mismo
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                  Puedes cerrar la sesión de cualquier usuario remotamente
                </p>
              </div>
              <button className="btn-secondary" onClick={fetchSesiones} style={{ fontSize: '0.8rem', padding: '6px 14px' }}>
                Actualizar
              </button>
            </div>

            {loadingSesiones ? (
              <div className="usr-empty">Cargando sesiones…</div>
            ) : sesiones.length === 0 ? (
              <div className="usr-empty" style={{ padding: '40px 0' }}>
                <FiActivity size={32} style={{ color: '#cbd5e1', marginBottom: 8 }} />
                <p>No hay sesiones activas en este momento.</p>
              </div>
            ) : (
              <table className="usr-table">
                <thead>
                  <tr>
                    <th>Usuario</th>
                    <th>Rol</th>
                    <th>IP</th>
                    <th>Inicio de sesión</th>
                    <th>Expira</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {sesiones.map(s => {
                    const meta = ROL_META[s.rol] || ROL_META.ASISTENTE;
                    return (
                      <tr key={s.token_id}>
                        <td>
                          <div className="usr-name-cell">
                            <div className="usr-avatar" style={{ background: meta.bg, color: meta.color }}>
                              {s.nombre.charAt(0).toUpperCase()}
                            </div>
                            <div className="usr-name-cell-info">
                              <span className="usr-name-cell-name">{s.nombre}</span>
                              <span className="usr-name-cell-email">@{s.username}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="usr-role-badge" style={{ color: meta.color, background: meta.bg }}>
                            {meta.label}
                          </span>
                        </td>
                        <td style={{ fontSize: '0.82rem', color: '#475569', fontFamily: 'monospace' }}>
                          {s.ip || <span style={{ color: '#cbd5e1' }}>—</span>}
                        </td>
                        <td style={{ fontSize: '0.82rem', color: '#475569' }}>
                          {new Date(s.created_at).toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })}
                        </td>
                        <td style={{ fontSize: '0.82rem', color: '#475569' }}>
                          {new Date(s.expires_at).toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' })}
                        </td>
                        <td>
                          <button
                            className="action-btn deactivate"
                            title="Cerrar sesión"
                            onClick={() => handleCerrarSesion(s.token_id, s.nombre)}
                          >
                            <FiLogOut size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* ── Create / Edit Modal ── */}
      {modal && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="um-modal" onClick={e => e.stopPropagation()}>

            {/* HEADER */}
            <div className="um-header" style={{ '--um-role-color': ROL_META[form.rol]?.color || '#274C8D' }}>
              <div className="um-header-avatar">
                {form.nombre ? form.nombre.trim().charAt(0).toUpperCase() : <FiUser size={22} />}
              </div>
              <div className="um-header-info">
                <h2>{modal === 'create' ? 'Nuevo Usuario' : 'Editar Usuario'}</h2>
                <p>{form.nombre.trim() || (modal === 'create' ? 'Completa el formulario' : 'Modifica la información')}</p>
              </div>
              {form.rol && (
                <span className="um-header-role" style={{ background: ROL_META[form.rol]?.bg, color: ROL_META[form.rol]?.color }}>
                  <FiShield size={10} /> {ROL_META[form.rol]?.label}
                </span>
              )}
              <button className="um-header-close" onClick={closeModal}><FiX size={16} /></button>
            </div>

            {/* BODY */}
            <form onSubmit={handleSave}>
              <div className="um-body">

                {/* — Sección identidad — */}
                <div className="um-section-label"><FiUser size={12} /> Información personal</div>
                <div className="um-grid2">
                  <div className="um-field" style={{ gridColumn: '1 / -1' }}>
                    <label>Nombre completo <span className="um-req">*</span></label>
                    <div className="um-input-wrap">
                      <FiUser className="um-icon" size={14} />
                      <input required placeholder="Ej: Juan Pérez López" value={form.nombre}
                        onChange={e => setForm({ ...form, nombre: e.target.value })} />
                    </div>
                  </div>
                  <div className="um-field">
                    <label>Usuario <span className="um-req">*</span></label>
                    <div className="um-input-wrap">
                      <FiAtSign className="um-icon" size={14} />
                      <input required placeholder="jperez" value={form.username}
                        onChange={e => setForm({ ...form, username: e.target.value })} />
                    </div>
                  </div>
                  <div className="um-field">
                    <label>Correo electrónico <span className="um-req">*</span></label>
                    <div className="um-input-wrap">
                      <FiMail className="um-icon" size={14} />
                      <input type="email" required placeholder="correo@congresonacional.hn" value={form.email}
                        onChange={e => setForm({ ...form, email: e.target.value })} />
                    </div>
                  </div>
                  <div className="um-field">
                    <label>Teléfono <span className="um-opt">opcional</span></label>
                    <div className="um-input-wrap">
                      <FiPhone className="um-icon" size={14} />
                      <input type="tel" placeholder="+504 9999-9999" value={form.telefono}
                        onChange={e => setForm({ ...form, telefono: e.target.value })} />
                    </div>
                  </div>
                  <div className="um-field">
                    <label>Cargo <span className="um-opt">opcional</span></label>
                    <div className="um-input-wrap">
                      <FiBriefcase className="um-icon" size={14} />
                      <input placeholder="Ej: Tesorero, Director" value={form.cargo}
                        onChange={e => setForm({ ...form, cargo: e.target.value })} />
                    </div>
                  </div>
                  <div className="um-field">
                    <label>Dependencia <span className="um-opt">opcional</span></label>
                    <div className="um-input-wrap">
                      <FiMapPin className="um-icon" size={14} />
                      <input placeholder="Ej: Alcaldía de Comayagua" value={form.dependencia}
                        onChange={e => setForm({ ...form, dependencia: e.target.value })} />
                    </div>
                  </div>
                </div>

                {/* — Sección acceso — */}
                <div className="um-section-label" style={{ marginTop: 6 }}><FiLock size={12} /> Acceso y permisos</div>
                <div className="um-grid2">
                  <div className="um-field">
                    <label>Rol <span className="um-req">*</span></label>
                    <div className="um-input-wrap">
                      <FiShield className="um-icon" size={14} />
                      <select value={form.rol} onChange={e => setForm({ ...form, rol: e.target.value })}>
                        {getRolesParaSelector(me?.rol).map(r => (
                          <option key={r} value={r}>{ROL_META[r]?.label || r}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="um-field">
                    <label>
                      Contraseña
                      {modal === 'create' ? <span className="um-req"> *</span> : <span className="um-opt"> vacío = sin cambios</span>}
                    </label>
                    <div className="um-input-wrap um-pass-wrap">
                      <FiLock className="um-icon" size={14} />
                      <input
                        type={showModalPass ? 'text' : 'password'}
                        required={modal === 'create'}
                        placeholder={modal === 'edit' ? '••••••••' : 'Mín. 8 car., 1 may., 1 núm.'}
                        value={form.password}
                        onChange={e => setForm({ ...form, password: e.target.value })}
                      />
                      <button type="button" className="um-eye" onClick={() => setShowModalPass(v => !v)} tabIndex={-1}>
                        {showModalPass ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                      </button>
                    </div>
                    {form.password && (() => {
                      const s = calcPassStrength(form.password);
                      return (
                        <div className="um-strength">
                          <div className="um-strength-bar">
                            {[1,2,3,4,5].map(i => (
                              <div key={i} className="um-strength-seg" style={{ background: i <= s.score ? s.color : '#e2e8f0' }} />
                            ))}
                          </div>
                          <span className="um-strength-txt" style={{ color: s.color }}>{s.label}</span>
                        </div>
                      );
                    })()}
                  </div>

                  {modal === 'create' && (
                    <div className="um-field" style={{ gridColumn: '1 / -1' }}>
                      <label>Confirmar contraseña <span className="um-req">*</span></label>
                      <div className="um-input-wrap um-pass-wrap">
                        <FiLock className="um-icon" size={14} />
                        <input
                          type={showConfirmPass ? 'text' : 'password'}
                          required placeholder="Repite la contraseña"
                          value={form.confirmPassword}
                          onChange={e => setForm({ ...form, confirmPassword: e.target.value })}
                        />
                        <button type="button" className="um-eye" onClick={() => setShowConfirmPass(v => !v)} tabIndex={-1}>
                          {showConfirmPass ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                        </button>
                      </div>
                      {form.password && form.confirmPassword && (
                        <div className={`um-match ${form.password === form.confirmPassword ? 'ok' : 'no'}`}>
                          {form.password === form.confirmPassword
                            ? <><FiCheck size={11} /> Las contraseñas coinciden</>
                            : <><FiX size={11} /> Las contraseñas no coinciden</>}
                        </div>
                      )}
                    </div>
                  )}
                </div>

              </div>

              {formErr && <div className="um-error"><FiX size={13} /> {formErr}</div>}

              {/* FOOTER */}
              <div className="um-footer">
                <button type="button" className="btn-secondary" onClick={closeModal}>Cancelar</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Guardando…' : modal === 'create'
                    ? <><FiUserPlus size={14} /> Crear Usuario</>
                    : <><FiCheck size={14} /> Guardar Cambios</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Confirm Toggle Modal ── */}
      {confirm && (
        <div className="modal-overlay" onClick={() => setConfirm(null)}>
          <div className="modal-box modal-sm" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{confirm.activo ? 'Desactivar Usuario' : 'Activar Usuario'}</h2>
              <button className="modal-close" onClick={() => setConfirm(null)}><FiX size={18} /></button>
            </div>
            <div className="confirm-body">
              {confirm.activo
                ? <>¿Deseas desactivar a <strong>{confirm.nombre}</strong>? No podrá iniciar sesión.</>
                : <>¿Deseas reactivar a <strong>{confirm.nombre}</strong>? Volverá a poder iniciar sesión.</>
              }
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setConfirm(null)}>Cancelar</button>
              <button
                className={confirm.activo ? 'btn-danger' : 'btn-success'}
                onClick={() => handleToggle(confirm)}
              >
                {confirm.activo ? 'Sí, desactivar' : 'Sí, activar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Unlock Confirmation Modal ── */}
      {unlockTarget && (
        <div className="modal-overlay" onClick={() => setUnlockTarget(null)}>
          <div className="modal-box modal-sm" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Desbloquear Cuenta</h2>
              <button className="modal-close" onClick={() => setUnlockTarget(null)}><FiX size={18} /></button>
            </div>
            <div className="confirm-body">
              ¿Deseas desbloquear la cuenta de <strong>{unlockTarget.nombre}</strong>? Podrá volver a iniciar sesión.
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setUnlockTarget(null)}>Cancelar</button>
              <button className="btn-success" onClick={() => handleUnlock(unlockTarget)}>
                <FiUnlock size={14} /> Desbloquear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Permissions Modal ── */}
      {permsUser && (
        <div className="modal-overlay" onClick={() => setPermsUser(null)}>
          <div className="um-modal perms-modal" onClick={e => e.stopPropagation()}>

            {/* Header con gradiente */}
            <div className="um-header">
              <div className="um-header-avatar" style={{ background: '#1d4491' }}><FiKey size={20} /></div>
              <div className="um-header-info">
                <h2>Acceso a Módulos</h2>
                <p>{permsUser.nombre}</p>
              </div>
              <button className="um-header-close" onClick={() => setPermsUser(null)} aria-label="Cerrar">
                <FiX size={18} />
              </button>
            </div>

            {/* Contador */}
            <div className="perms-count-bar">
              <span className="perms-count-badge">{selectedMods.size}</span>
              <span className="perms-count-label"> de {allModulos.length} módulos activados</span>
            </div>

            {/* Lista */}
            <div className="perms-body">
              <div className="perms-list">
                {allModulos.map(m => {
                  const active = selectedMods.has(m.clave);
                  return (
                    <label key={m.clave} className={`perms-item${active ? ' perms-item--on' : ''}`}>
                      <div className={`perms-item-check${active ? ' perms-item-check--on' : ''}`}>
                        {active && <FiCheck size={12} />}
                      </div>
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleMod(m.clave)}
                        style={{ display: 'none' }}
                      />
                      <span className="perms-item-name">{MODULOS_LABELS[m.clave] || m.nombre}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="um-footer">
              <button className="btn-secondary" onClick={() => setPermsUser(null)}>Cancelar</button>
              <button className="btn-primary" onClick={savePerms} disabled={permsSaving}>
                {permsSaving ? 'Guardando…' : <><FiCheck size={15} /> Guardar Módulos</>}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ── Toast ────────────────────────────────────────── */}
      {toast && (
        <div className={`usr-toast usr-toast--${toast.type}`} role="alert">
          <span className="usr-toast-msg">{toast.msg}</span>
          <button className="usr-toast-close" onClick={() => setToast(null)} aria-label="Cerrar">×</button>
        </div>
      )}

      {/* ── Confirmar cerrar sesión remota ── */}
      {sesionConfirm && (
        <div className="modal-overlay" onClick={() => setSesionConfirm(null)}>
          <div className="modal-box modal-sm" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Cerrar Sesión Remota</h2>
              <button className="modal-close" onClick={() => setSesionConfirm(null)}><FiX size={18} /></button>
            </div>
            <div className="confirm-body">
              ¿Deseas cerrar la sesión activa de <strong>{sesionConfirm.nombre}</strong>?
              El usuario será desconectado en los próximos minutos.
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setSesionConfirm(null)}>Cancelar</button>
              <button className="btn-danger" onClick={confirmarCerrarSesion}>
                <FiLogOut size={14} /> Cerrar Sesión
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}