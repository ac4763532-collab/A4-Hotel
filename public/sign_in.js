const inputfield = document.querySelector('#input');
const outputfield = document.querySelector('#poutput');

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone) {
    return /^\d{10}$/.test(phone);
}

document.querySelector('.sign_in_btn a').addEventListener('click', async function (e) {
    e.preventDefault();

    const firstName = document.getElementById('F_name').value.trim();
    const lastName = document.getElementById('L_name').value.trim();
    const phone = document.getElementById('p_no').value.trim();
    const email = document.getElementById('e_id').value.trim();
    const password = document.getElementById('input').value.trim();
    const output = document.getElementById('poutput');

    if (!firstName || !lastName || !phone || !email || !password) {
        output.textContent = 'Please fill in all fields.';
        output.style.color = 'red';
        return;
    }

    if (!isValidPhone(phone)) {
        output.textContent = 'Enter a valid 10-digit phone number.';
        output.style.color = 'red';
        document.getElementById('p_no').focus();
        return;
    }

    if (!isValidEmail(email)) {
        output.textContent = 'Enter a valid email address.';
        output.style.color = 'red';
        document.getElementById('e_id').focus();
        return;
    }

    try {
        const response = await fetch('/api/signin', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password, firstName, lastName, phone })
        });

        const data = await response.json();
        
        if (data.success) {
            output.textContent = `Welcome, ${firstName} ${lastName}!`;
            output.style.color = 'green';
            // Redirect to home page after successful sign in
            setTimeout(() => {
                window.location.href = '/index.html';
            }, 1500);
        } else {
            output.textContent = data.message;
            output.style.color = 'red';
        }
    } catch (error) {
        output.textContent = 'An error occurred. Please try again.';
        output.style.color = 'red';
    }
});

document.getElementById('p_no').addEventListener('input', function () {
    const el = document.getElementById('p_no');
    if (isValidPhone(el.value.trim())) {
        el.style.borderColor = '#28a745';
    } else {
        el.style.borderColor = '#dc3545';
    }
});

document.getElementById('e_id').addEventListener('input', function () {
    const el = document.getElementById('e_id');
    if (isValidEmail(el.value.trim())) {
        el.style.borderColor = '#28a745';
    } else {
        el.style.borderColor = '#dc3545';
    }
});

inputfield.addEventListener('input', function () {
    console.log(inputfield.value);
    let password = inputfield.value;
    if (password.length < 8) {
        outputfield.innerText = 'Password is too short';
        outputfield.style.color = 'red';
    } else {
        console.log();
        if (password.search(/[A-Z]/) == -1) {
            outputfield.innerText = 'Missing a Uppar Alphabet...';
            outputfield.style.color = 'red';

        }
        else if (password.search(/[a-z]/)==-1) {
            outputfield.innerText = 'Missing a Lower Alphabet...'
            outputfield.style.color = 'red';
        }
        else if(password.search(/[0-9]/)==-1){
            outputfield.innerText = 'Missing a numbers...'
          outputfield.style.color='red';
        }
        else if(password.search(/[!\@\#\$\%\^\&\*\(\)\_\+\{\}\:\"\<\>\?\|\[\]\\\;\'\,]/)==-1){
            outputfield.innerText = 'Missing a spaicial charecter...';
          outputfield.style.color='red';
        }
        else{
            outputfield.innerText = 'Strong password...'
          outputfield.style.color='green';
        }
    }
});