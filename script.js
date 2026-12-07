// Configuración de Supabase
const SUPABASE_URL = 'https://uqfyqlrjlbdceqvzelqa.supabase.co';
const SUPABASE_KEY = 'sb_publishable__pozxqq4r1_pJ6QhYzMBMA_309QG9Y6'; 

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

document.addEventListener('DOMContentLoaded', () => {
    // Secciones principales del panel derecho
    const authMainSection = document.getElementById('authMainSection');
    const forgotPasswordSection = document.getElementById('forgotPasswordSection');
    const resetPasswordSection = document.getElementById('resetPasswordSection');

    // Elementos de Login / Registro
    const loginForm = document.getElementById('loginForm');
    const formTitle = document.getElementById('formTitle');
    const formSub = document.getElementById('formSub');
    const nombreGroup = document.getElementById('nombreGroup');
    const nombreInput = document.getElementById('nombre');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const passwordRequirements = document.getElementById('passwordRequirements');
    const roleSelect = document.getElementById('role');
    const rememberMeCheck = document.getElementById('rememberMe');
    const btnSubmit = document.getElementById('btnSubmit');
    const formActions = document.getElementById('formActions');
    const toggleAuth = document.getElementById('toggleAuth');
    const toggleText = document.getElementById('toggleText');

    // Elementos de Recuperación de Contraseña
    const btnForgotPassword = document.getElementById('btnForgotPassword');
    const forgotForm = document.getElementById('forgotForm');
    const recoveryEmailInput = document.getElementById('recoveryEmail');
    const recoveryFeedback = document.getElementById('recoveryFeedback');
    const btnSendRecovery = document.getElementById('btnSendRecovery');
    const btnBackToLoginFromForgot = document.getElementById('btnBackToLoginFromForgot');

    // Elementos de Nueva Contraseña (Recovery Callback)
    const resetPasswordForm = document.getElementById('resetPasswordForm');
    const newPasswordInput = document.getElementById('newPassword');
    const confirmNewPasswordInput = document.getElementById('confirmNewPassword');
    const btnSaveNewPassword = document.getElementById('btnSaveNewPassword');
    const btnBackToLoginFromReset = document.getElementById('btnBackToLoginFromReset');

    // Requisitos visuales de contraseña
    const reqsRegistro = {
        length: document.getElementById('reqLength'),
        upper: document.getElementById('reqUpper'),
        lower: document.getElementById('reqLower'),
        num: document.getElementById('reqNum'),
        spec: document.getElementById('reqSpec')
    };

    const reqsReset = {
        length: document.getElementById('resetReqLength'),
        upper: document.getElementById('resetReqUpper'),
        lower: document.getElementById('resetReqLower'),
        num: document.getElementById('resetReqNum'),
        spec: document.getElementById('resetReqSpec')
    };

    let isRegisterMode = false;

    // --- 0. CAMBIAR ENTRE VISTAS (LOGIN / OLVIDÉ CONTRASEÑA / NUEVA CONTRASEÑA) ---
    function mostrarVistaAuth(vista) {
        if (authMainSection) authMainSection.style.display = vista === 'main' ? 'block' : 'none';
        if (forgotPasswordSection) forgotPasswordSection.style.display = vista === 'forgot' ? 'block' : 'none';
        if (resetPasswordSection) resetPasswordSection.style.display = vista === 'reset' ? 'block' : 'none';
    }

    // --- 1. RESTAURAR CREDENCIALES RECORDADAS (RECORDARME) ---
    const savedEmail = localStorage.getItem('repairflow_remember_email');
    const savedRole = localStorage.getItem('repairflow_remember_role');
    if (savedEmail && emailInput) {
        emailInput.value = savedEmail;
        if (rememberMeCheck) rememberMeCheck.checked = true;
    }
    if (savedRole && roleSelect) {
        roleSelect.value = savedRole;
    }

    // --- 2. BOTÓN MOSTRAR / OCULTAR CONTRASEÑA ---
    document.querySelectorAll('.btn-toggle-eye').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            const input = document.getElementById(targetId);
            if (!input) return;

            const isPass = input.type === 'password';
            input.type = isPass ? 'text' : 'password';
            btn.innerHTML = isPass
                ? '<i class="fa-regular fa-eye-slash"></i>'
                : '<i class="fa-regular fa-eye"></i>';
        });
    });

    // --- 3. VALIDADOR DE FORTALEZA DE CONTRASEÑA ---
    function validarPassword(pass, elementosUI = null) {
        const checks = {
            length: pass.length >= 8,
            upper: /[A-Z]/.test(pass),
            lower: /[a-z]/.test(pass),
            num: /[0-9]/.test(pass),
            spec: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pass)
        };

        if (elementosUI) {
            actualizarUIRequisito(elementosUI.length, checks.length, 'Mínimo 8 caracteres');
            actualizarUIRequisito(elementosUI.upper, checks.upper, 'Al menos una mayúscula (A-Z)');
            actualizarUIRequisito(elementosUI.lower, checks.lower, 'Al menos una minúscula (a-z)');
            actualizarUIRequisito(elementosUI.num, checks.num, 'Al menos un número (0-9)');
            actualizarUIRequisito(elementosUI.spec, checks.spec, 'Al menos un carácter especial (@, #, $, %, etc.)');
        }

        return checks.length && checks.upper && checks.lower && checks.num && checks.spec;
    }

    function actualizarUIRequisito(elemento, cumplido, texto) {
        if (!elemento) return;
        if (cumplido) {
            elemento.style.color = '#059669';
            elemento.innerHTML = `<i class="fa-solid fa-circle-check"></i>${texto}`;
        } else {
            elemento.style.color = '#64748b';
            elemento.innerHTML = `<i class="fa-regular fa-circle"></i>${texto}`;
        }
    }

    if (passwordInput) {
        passwordInput.addEventListener('input', () => {
            if (isRegisterMode) {
                validarPassword(passwordInput.value, reqsRegistro);
            }
        });
    }

    if (newPasswordInput) {
        newPasswordInput.addEventListener('input', () => {
            validarPassword(newPasswordInput.value, reqsReset);
        });
    }

    // --- 4. DETECTAR SI EL USUARIO VIENE DESDE UN ENLACE DE RECUPERACIÓN DE CONTRASEÑA ---
    if (window.location.hash && window.location.hash.includes('type=recovery')) {
        mostrarVistaAuth('reset');
    }

    supabaseClient.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
            mostrarVistaAuth('reset');
        }
    });

    // --- 5. NAVEGACIÓN ENTRE LOGIN, REGISTRO Y RECUPERACIÓN ---
    if (btnForgotPassword) {
        btnForgotPassword.addEventListener('click', (e) => {
            e.preventDefault();
            if (recoveryEmailInput && emailInput && emailInput.value.trim()) {
                recoveryEmailInput.value = emailInput.value.trim();
            }
            if (recoveryFeedback) recoveryFeedback.style.display = 'none';
            mostrarVistaAuth('forgot');
        });
    }

    if (btnBackToLoginFromForgot) {
        btnBackToLoginFromForgot.addEventListener('click', (e) => {
            e.preventDefault();
            mostrarVistaAuth('main');
        });
    }

    if (btnBackToLoginFromReset) {
        btnBackToLoginFromReset.addEventListener('click', (e) => {
            e.preventDefault();
            window.history.replaceState(null, '', window.location.pathname);
            mostrarVistaAuth('main');
        });
    }

    // Enviar correo de restablecimiento de contraseña
    if (forgotForm) {
        forgotForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const correo = recoveryEmailInput.value.trim();
            if (!correo) return;

            btnSendRecovery.disabled = true;
            btnSendRecovery.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Enviando enlace...</span>';

            try {
                const redirectUrl = window.location.origin + window.location.pathname;
                const { error } = await supabaseClient.auth.resetPasswordForEmail(correo, {
                    redirectTo: redirectUrl
                });

                if (error) {
                    alert('No se pudo enviar el enlace: ' + error.message);
                } else if (recoveryFeedback) {
                    recoveryFeedback.style.display = 'block';
                    recoveryFeedback.innerHTML = `
                        <strong><i class="fa-solid fa-circle-check"></i> ¡Enlace enviado a ${correo}!</strong><br>
                        Revisa tu bandeja de entrada (o carpeta de spam) y haz clic en el enlace para crear tu nueva contraseña.
                    `;
                }
            } catch (err) {
                console.error('Error al solicitar recuperación:', err);
                alert('Ocurrió un error al intentar enviar el correo de recuperación.');
            } finally {
                btnSendRecovery.disabled = false;
                btnSendRecovery.innerHTML = '<i class="fa-solid fa-paper-plane"></i><span>Enviar Enlace de Recuperación</span>';
            }
        });
    }

    // Guardar la nueva contraseña establecida por el usuario
    if (resetPasswordForm) {
        resetPasswordForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const nuevaClave = newPasswordInput.value.trim();
            const confirmarClave = confirmNewPasswordInput.value.trim();

            if (!validarPassword(nuevaClave, reqsReset)) {
                alert('La nueva contraseña debe cumplir con todos los requisitos de seguridad.');
                return;
            }

            if (nuevaClave !== confirmarClave) {
                alert('Las contraseñas no coinciden. Verifica ambos campos.');
                return;
            }

            btnSaveNewPassword.disabled = true;
            btnSaveNewPassword.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Actualizando...</span>';

            try {
                const { error } = await supabaseClient.auth.updateUser({
                    password: nuevaClave
                });

                if (error) {
                    alert('Error al actualizar la contraseña: ' + error.message);
                } else {
                    alert('¡Tu contraseña ha sido actualizada exitosamente! Ahora puedes iniciar sesión con tu nueva clave.');
                    resetPasswordForm.reset();
                    window.history.replaceState(null, '', window.location.pathname);
                    mostrarVistaAuth('main');
                }
            } catch (err) {
                console.error('Error al actualizar contraseña:', err);
                alert('Ocurrió un error inesperado al guardar la nueva contraseña.');
            } finally {
                btnSaveNewPassword.disabled = false;
                btnSaveNewPassword.innerHTML = '<i class="fa-solid fa-check"></i><span>Guardar Nueva Contraseña</span>';
            }
        });
    }

    // --- 6. ALTERNAR ENTRE INICIAR SESIÓN Y REGISTRO ---
    if (toggleAuth) {
        toggleAuth.addEventListener('click', (e) => {
            e.preventDefault();
            isRegisterMode = !isRegisterMode;

            if (isRegisterMode) {
                formTitle.textContent = 'Crear Nueva Cuenta';
                formSub.textContent = 'Ingresa tus datos para registrarte en la plataforma';
                nombreGroup.style.display = 'block';
                nombreInput.setAttribute('required', 'true');
                passwordRequirements.style.display = 'block';
                formActions.style.display = 'none';
                btnSubmit.innerHTML = '<span>Registrar Cuenta</span><i class="fa-solid fa-user-plus"></i>';
                toggleText.textContent = '¿Ya tienes una cuenta?';
                toggleAuth.textContent = 'Inicia sesión aquí';
                validarPassword(passwordInput.value, reqsRegistro);
            } else {
                formTitle.textContent = 'Bienvenido de nuevo';
                formSub.textContent = 'Ingresa tus credenciales para acceder a la plataforma';
                nombreGroup.style.display = 'none';
                nombreInput.removeAttribute('required');
                passwordRequirements.style.display = 'none';
                formActions.style.display = 'flex';
                btnSubmit.innerHTML = '<span>Iniciar Sesión</span><i class="fa-solid fa-arrow-right"></i>';
                toggleText.textContent = '¿No tienes una cuenta aún?';
                toggleAuth.textContent = 'Regístrate aquí';
            }
        });
    }

    // --- 7. PROCESAR ENVÍO DE LOGIN O REGISTRO ---
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const email = emailInput.value.trim();
            const password = passwordInput.value.trim();
            const role = roleSelect ? roleSelect.value : 'tecnico';
            const nombre = nombreInput ? nombreInput.value.trim() : '';

            if (isRegisterMode && !validarPassword(password, reqsRegistro)) {
                alert('La contraseña debe cumplir con todos los requisitos de seguridad (mínimo 8 caracteres, mayúscula, minúscula, número y carácter especial).');
                return;
            }

            btnSubmit.disabled = true;
            btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Procesando...</span>';

            try {
                if (isRegisterMode) {
                    const { data: authData, error: authError } = await supabaseClient.auth.signUp({
                        email: email,
                        password: password
                    });

                    if (authError) {
                        alert('Error al registrar cuenta: ' + authError.message);
                        return;
                    }

                    if (authData.user) {
                        let rolFormateado = 'tecnico';
                        if (role === 'admin') rolFormateado = 'admin';
                        else if (role === 'recep' || role === 'recepcion') rolFormateado = 'recepcion';
                        else if (role === 'ingeniero') rolFormateado = 'ingeniero';
                        else if (role === 'tecnico') rolFormateado = 'tecnico';

                        const nombreFinal = nombre || email.split('@')[0];

                        const { error: dbError } = await supabaseClient
                            .from('usuarios')
                            .insert([
                                {
                                    id: authData.user.id,
                                    nombre: nombreFinal,
                                    correo: email,
                                    rol: rolFormateado
                                }
                            ]);

                        if (dbError) {
                            console.error('Error insertando en la BD:', dbError);
                            alert('Aviso: Cuenta creada en Auth, pero ocurrió un problema guardando el rol. Revisa las políticas RLS.');
                        } else {
                            alert('¡Cuenta registrada exitosamente! Ya puedes iniciar sesión con tus datos.');
                            toggleAuth.click();
                        }
                    }

                } else {
                    // 1. Validar correo y contraseña en Supabase Auth
                    const { data, error } = await supabaseClient.auth.signInWithPassword({
                        email: email,
                        password: password
                    });

                    if (error || !data.user) {
                        alert('Error al ingresar: La cuenta no está registrada o la contraseña es incorrecta.');
                        return;
                    }

                    // 2. Buscar su perfil y rol real en la tabla 'usuarios'
                    const { data: perfil, error: perfilError } = await supabaseClient
                        .from('usuarios')
                        .select('nombre, rol')
                        .eq('id', data.user.id)
                        .maybeSingle();

                    // Si el usuario no tiene registro en la tabla 'usuarios', cerrar sesión y bloquear
                    if (perfilError || !perfil) {
                        await supabaseClient.auth.signOut();
                        alert('Acceso denegado: Esta cuenta no está registrada en el personal del taller.');
                        return;
                    }

                    // 3. Normalizar roles para comparar (ej. 'recep' y 'recepcion' equivalen al mismo)
                    const normalizarRol = (r) => {
                        const limpio = (r || '').toLowerCase().trim();
                        return limpio === 'recep' ? 'recepcion' : limpio;
                    };

                    const rolSeleccionado = normalizarRol(role);
                    const rolReal = normalizarRol(perfil.rol);

                    // 4. Si eligió un rol distinto al suyo, cerrar sesión y avisar
                    if (rolSeleccionado !== rolReal) {
                        await supabaseClient.auth.signOut();
                        alert(`Rol incorrecto: Tu cuenta no tiene permisos para entrar como "${roleSelect.options[roleSelect.selectedIndex].text}". Selecciona tu rol correcto.`);
                        return;
                    }

                    // 5. Todo correcto: guardar datos y redirigir
                    if (rememberMeCheck && rememberMeCheck.checked) {
                        localStorage.setItem('repairflow_remember_email', email);
                        localStorage.setItem('repairflow_remember_role', role);
                    } else {
                        localStorage.removeItem('repairflow_remember_email');
                        localStorage.removeItem('repairflow_remember_role');
                    }

                    const userName = perfil.nombre ? perfil.nombre : email.split('@')[0];
                    localStorage.setItem('userName', userName);
                    localStorage.setItem('userRole', rolReal);

                    if (rolReal === 'admin') {
                        window.location.href = 'dashboard.html';
                    } else if (rolReal === 'tecnico' || rolReal === 'ingeniero') {
                        window.location.href = 'tecnico.html';
                    } else if (rolReal === 'recepcion') {
                        window.location.href = 'recepcion.html';
                    } else {
                        window.location.href = 'tecnico.html';
                    }
                }
            } catch (err) {
                console.error('Error inesperado:', err);
                alert('Ocurrió un error al intentar conectarse con el servidor.');
            } finally {
                btnSubmit.disabled = false;
                btnSubmit.innerHTML = isRegisterMode
                    ? '<span>Registrar Cuenta</span><i class="fa-solid fa-user-plus"></i>'
                    : '<span>Iniciar Sesión</span><i class="fa-solid fa-arrow-right"></i>';
            }
        });
    }
});