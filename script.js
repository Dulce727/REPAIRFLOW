// Configuración de Supabase
const SUPABASE_URL = 'https://uqfyqlrjlbdceqvzelqa.supabase.co';
const SUPABASE_KEY = 'sb_publishable__pozxqq4r1_pJ6QhYzMBMA_309QG9Y6'; 

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('loginForm');
    const formTitle = document.getElementById('formTitle');
    const formSub = document.getElementById('formSub');
    const nombreGroup = document.getElementById('nombreGroup');
    const nombreInput = document.getElementById('nombre');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const passwordRequirements = document.getElementById('passwordRequirements');
    const roleSelect = document.getElementById('role');
    const btnSubmit = document.getElementById('btnSubmit');
    const formActions = document.getElementById('formActions');
    const toggleAuth = document.getElementById('toggleAuth');
    const toggleText = document.getElementById('toggleText');

    // Elementos de la lista de validación visual
    const reqLength = document.getElementById('reqLength');
    const reqUpper = document.getElementById('reqUpper');
    const reqLower = document.getElementById('reqLower');
    const reqNum = document.getElementById('reqNum');
    const reqSpec = document.getElementById('reqSpec');

    let isRegisterMode = false;

    // Evaluador de la fortaleza de contraseña
    function validarPassword(pass) {
        const checks = {
            length: pass.length >= 8,
            upper: /[A-Z]/.test(pass),
            lower: /[a-z]/.test(pass),
            num: /[0-9]/.test(pass),
            spec: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pass)
        };

        if (isRegisterMode) {
            actualizarUIRequisito(reqLength, checks.length, 'Mínimo 8 caracteres');
            actualizarUIRequisito(reqUpper, checks.upper, 'Al menos una mayúscula (A-Z)');
            actualizarUIRequisito(reqLower, checks.lower, 'Al menos una minúscula (a-z)');
            actualizarUIRequisito(reqNum, checks.num, 'Al menos un número (0-9)');
            actualizarUIRequisito(reqSpec, checks.spec, 'Al menos un carácter especial (@, #, $, %, etc.)');
        }

        return checks.length && checks.upper && checks.lower && checks.num && checks.spec;
    }

    function actualizarUIRequisito(elemento, cumplido, texto) {
        if (!elemento) return;
        if (cumplido) {
            elemento.style.color = '#10b981'; // Verde
            elemento.innerHTML = `<i class="fa-solid fa-circle-check" style="margin-right: 6px;"></i>${texto}`;
        } else {
            elemento.style.color = '#64748b'; // Gris
            elemento.innerHTML = `<i class="fa-regular fa-circle" style="margin-right: 6px;"></i>${texto}`;
        }
    }

    // Escuchar el tipeo en el campo de contraseña
    if (passwordInput) {
        passwordInput.addEventListener('input', () => {
            if (isRegisterMode) {
                validarPassword(passwordInput.value);
            }
        });
    }

    // Alternar la interfaz entre Iniciar Sesión y Registro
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
                btnSubmit.textContent = 'Registrar Cuenta';
                toggleText.textContent = '¿Ya tienes una cuenta?';
                toggleAuth.textContent = 'Inicia sesión aquí';
                validarPassword(passwordInput.value);
            } else {
                formTitle.textContent = 'Bienvenido de nuevo';
                formSub.textContent = 'Ingresa tus credenciales para acceder a la plataforma';
                nombreGroup.style.display = 'none';
                nombreInput.removeAttribute('required');
                passwordRequirements.style.display = 'none';
                formActions.style.display = 'flex';
                btnSubmit.textContent = 'Iniciar Sesión';
                toggleText.textContent = '¿No tienes una cuenta aún?';
                toggleAuth.textContent = 'Regístrate aquí';
            }
        });
    }

    // Procesar el envío del formulario
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const email = emailInput.value.trim();
            const password = passwordInput.value.trim();
            const role = roleSelect ? roleSelect.value : 'tecnico';
            const nombre = nombreInput ? nombreInput.value.trim() : '';

            if (isRegisterMode && !validarPassword(password)) {
                alert('La contraseña debe cumplir con todos los requisitos de seguridad (mínimo 8 caracteres, mayúscula, minúscula, número y carácter especial).');
                return;
            }

            btnSubmit.disabled = true;
            btnSubmit.textContent = 'Procesando...';

            try {
                if (isRegisterMode) {
                    // --- 1. MODO REGISTRO EN SUPABASE AUTH ---
                    const { data: authData, error: authError } = await supabaseClient.auth.signUp({
                        email: email,
                        password: password
                    });

                    if (authError) {
                        alert('Error al registrar cuenta: ' + authError.message);
                        return;
                    }

                    if (authData.user) {
                        // Formatear el rol para cumplir con la tabla 'usuarios'
                        let rolFormateado = 'tecnico';
                        if (role === 'admin') rolFormateado = 'admin';
                        else if (role === 'recep' || role === 'recepcion') rolFormateado = 'recepcion';
                        else if (role === 'ingeniero') rolFormateado = 'ingeniero';
                        else if (role === 'tecnico') rolFormateado = 'tecnico';

                        const nombreFinal = nombre || email.split('@')[0];

                        // --- 2. INSERTAR PERFIL EN LA TABLA USUARIOS ---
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
                            toggleAuth.click(); // Regresa al formulario de login
                        }
                    }

                } else {
                    // --- MODO INICIO DE SESIÓN ---
                    const { data, error } = await supabaseClient.auth.signInWithPassword({
                        email: email,
                        password: password
                    });

                    if (error) {
                        alert('Error al ingresar: Verifique su correo o contraseña.');
                        return;
                    }

                    // Consultar el nombre y el rol guardados en la tabla 'usuarios'
                    const { data: perfil } = await supabaseClient
                        .from('usuarios')
                        .select('nombre, rol')
                        .eq('id', data.user.id)
                        .maybeSingle();

                    const userRole = perfil ? perfil.rol : role;
                    const userName = perfil && perfil.nombre ? perfil.nombre : email.split('@')[0];

                    // GUARDAR EL NOMBRE Y EL ROL EN LOCALSTORAGE
                    localStorage.setItem('userName', userName);
                    localStorage.setItem('userRole', userRole);

                    // Redirección según el rol asignado
                    if (userRole === 'admin') {
                        window.location.href = 'dashboard.html';
                    } else if (userRole === 'tecnico' || userRole === 'ingeniero') {
                        window.location.href = 'tecnico.html';
                    } else if (userRole === 'recepcion' || userRole === 'recep') {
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
                btnSubmit.textContent = isRegisterMode ? 'Registrar Cuenta' : 'Iniciar Sesión';
            }
        });
    }
});