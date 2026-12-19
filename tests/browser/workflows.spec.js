import {test,expect} from '@playwright/test';
const id='11111111-1111-1111-1111-111111111111';
async function session(page,approved,{tutorialSeen=true,role='user',users=[],tools=[{id:1,name:'Test equipment',category:'Metrology',status:'up',license_req:true}],bookings=[],userToolLicenses=[],slotWatches=[]}={}) {
 if(tutorialSeen) await page.addInitScript(()=>localStorage.setItem('mmi_tutorial_seen','true'));
 await page.addInitScript(({id})=>localStorage.setItem('sb-localhost-auth-token',JSON.stringify({access_token:'test-token',refresh_token:'refresh',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id,email:'a@example.com',aud:'authenticated'}})),{id});
 await page.route('http://localhost:54321/**',async route=>{
 const url=new URL(route.request().url());
 const path=url.pathname;
 let body=[];
 if(path.includes('profiles')) {
 const single=route.request().headers().accept?.includes('vnd.pgrst.object');
 body=single ? {id,first_name:'Test',last_name:'Member',job_title:'Scientist',access_level:role,is_approved:approved,licenses:{'1':'level_3'},projects:[]} : users;
 } else if(path.includes('/rest/v1/user_tool_licenses')) {
 const userFilter=url.searchParams.get('user_id');
 const uid=userFilter?.startsWith('eq.') ? userFilter.slice(3) : null;
 body=uid ? userToolLicenses.filter(r=>r.user_id===uid) : userToolLicenses;
 } else if(path.includes('/rest/v1/slot_watches')) {
 body=slotWatches;
 } else if(path.includes('/rest/v1/bookings')) {
 let rows=[...bookings];
 const statusEq=url.searchParams.get('status');
 if(statusEq?.startsWith('eq.')) rows=rows.filter(b=>b.status===statusEq.slice(3));
 const userEq=url.searchParams.get('user_id');
 if(userEq?.startsWith('eq.')) rows=rows.filter(b=>b.user_id===userEq.slice(3));
 const toolEq=url.searchParams.get('tool_id');
 if(toolEq?.startsWith('eq.')) rows=rows.filter(b=>String(b.tool_id)===toolEq.slice(3));
 for(const expr of url.searchParams.getAll('date')) {
  if(expr.startsWith('gte.')) rows=rows.filter(b=>b.date>=expr.slice(4));
  if(expr.startsWith('lte.')) rows=rows.filter(b=>b.date<=expr.slice(4));
 }
 const idGt=url.searchParams.get('id');
 if(idGt?.startsWith('gt.')) rows=rows.filter(b=>Number(b.id)>Number(idGt.slice(3)));
 const offset=Number(url.searchParams.get('offset')||0);
 const limitParam=url.searchParams.get('limit');
 if(limitParam!==null) rows=rows.slice(offset,offset+Number(limitParam));
 body=rows;
 } else if(path.includes('tools')) {
 body=tools;
 } else if(path.includes('has_calendar_token')) {
 body=false;
 } else if(path.includes('auth/v1/user')) {
 body={id,email:'a@example.com'};
 } else if(path.includes('create_bookings')) {
 const {p_ranges}=route.request().postDataJSON();
 expect(p_ranges).toHaveLength(1);expect(p_ranges[0]).not.toHaveProperty('user_id');
 body=p_ranges.map((r,i)=>({...r,id:i+1,user_id:id,user_name:'Test Member',tool_name:'Test equipment',created_at:new Date().toISOString(),starts_at:r.date+'T10:00:00Z',ends_at:r.date+'T11:00:00Z'}));
 }
 await route.fulfill({json:body,headers:{'Access-Control-Allow-Origin':'*'}});
 });
}

test('admin searches and sorts equipment and saves the license for the matching row', async ({ page }) => {
    const member = {
        id: '22222222-2222-2222-2222-222222222222', first_name: 'Lab', last_name: 'Member',
        access_level: 'user', is_approved: true, licenses: ['12'], projects: [],
    };
    const tools = [
        { id: 12, name: 'Zeiss', category: 'Imaging' },
        { id: 4, name: 'Alpha', category: 'Metrology' },
        { id: 7, name: 'Beta', category: 'Imaging' },
    ].map(tool => ({ ...tool, status: 'up', license_req: true }));
    await session(page, true, { role: 'admin', users: [member], tools });
    let savedLicense;
    await page.route('**/rpc/set_user_tool_license', async route => {
        savedLicense = route.request().postDataJSON();
        await route.fulfill({ json: { licenses: { 12: 'level_3', 7: 'level_3' } } });
    });
    await page.goto('./?view=users');
    await page.getByRole('button', { name: 'Manage Access' }).click();

    const search = page.getByRole('searchbox', { name: 'Search equipment' });
    const sort = page.getByLabel('Sort equipment');
    const rows = page.getByRole('list', { name: 'Equipment licenses' }).getByRole('listitem');
    await expect(rows).toHaveText([/Alpha/, /Beta/, /Zeiss/]);
    await sort.selectOption('name-desc');
    await expect(rows).toHaveText([/Zeiss/, /Beta/, /Alpha/]);
    await sort.selectOption('category');
    await expect(rows).toHaveText([/Beta/, /Zeiss/, /Alpha/]);
    await sort.selectOption('license');
    await expect(rows).toHaveText([/Zeiss/, /Alpha/, /Beta/]);

    await search.fill('  IMAGING ');
    await expect(rows).toHaveText([/Zeiss/, /Beta/]);
    await rows.filter({ hasText: 'Beta' }).getByRole('button', { name: 'Level III', exact: true }).click();
    await expect(rows).toHaveText([/Beta/, /Zeiss/]);
    expect(savedLicense).toEqual({ p_user_id: member.id, p_tool_id: 7, p_level: 'level_3' });
    await expect(search).toHaveValue('  IMAGING ');
    await expect(sort).toHaveValue('license');

    await search.fill('12');
    await expect(rows).toHaveText([/Zeiss/]);
    await search.fill('unknown');
    await expect(page.getByText('No equipment matches your search.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear equipment search' }).click();
    await expect(rows).toHaveCount(3);
    await search.fill('beta');
    await expect(rows).toHaveText([/Beta/]);
    await page.getByRole('button', { name: 'Close user details' }).click();
    await page.getByRole('button', { name: 'Manage Access' }).click();
    await expect(search).toHaveValue('');
    await expect(sort).toHaveValue('name-asc');
});
test('pending account stays outside the booking interface',async({page})=>{
 await session(page,false);await page.goto('./');await expect(page.getByRole('heading',{name:'Account Pending Approval'})).toBeVisible();await expect(page.getByRole('button',{name:'Confirm',exact:true})).toHaveCount(0);
});
test('licensed user books with the server command through the accessible form',async({page})=>{
 await session(page,true);await page.goto('./?view=tools');
 await page.getByRole('button',{name:/^Book$/}).first().click();
 await page.getByLabel('Date',{exact:true}).fill('2035-01-15');
 await page.getByLabel('Start',{exact:true}).selectOption('10:00');await page.getByLabel('End',{exact:true}).selectOption('11:00');
 await expect(page.getByRole('button',{name:'Check & Apply Time'})).toBeEnabled();await page.getByRole('button',{name:'Check & Apply Time'}).click();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();await expect(page.getByText('Successfully created 1 reservation(s).')).toBeVisible();
});
test('quick-start tutorial opens once on first visit and can be completed',async({page})=>{
 await session(page,true,{tutorialSeen:false});await page.goto('./');
 const dialog=page.getByRole('dialog',{name:'Quick-start tutorial'});
 await expect(dialog).toBeVisible();await expect(dialog.getByText('Step 1 of',{exact:false})).toBeVisible();
 await expect(dialog.getByRole('heading',{name:'Administration'})).toHaveCount(0);
 while(await dialog.getByRole('button',{name:'Next'}).count()) await dialog.getByRole('button',{name:'Next'}).click();
 await expect(dialog.getByRole('heading',{name:"You're all set"})).toBeVisible();
 await dialog.getByRole('button',{name:'Finish'}).click();await expect(dialog).toHaveCount(0);
 await page.reload();await expect(page.getByRole('button',{name:'Tutorial',exact:true})).toBeVisible();
 await expect(page.getByRole('dialog',{name:'Quick-start tutorial'})).toHaveCount(0);
});
test('sidebar tutorial entry opens the tour and jumps to a page',async({page})=>{
 await session(page,true);await page.goto('./');
 await expect(page.getByRole('dialog',{name:'Quick-start tutorial'})).toHaveCount(0);
 await page.getByRole('button',{name:'Tutorial',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Quick-start tutorial'});await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:/Step 3:/}).click();
 await dialog.getByRole('button',{name:'Go to Equipment List'}).click();
 await expect(dialog).toHaveCount(0);await expect(page).toHaveURL(/view=tools/);
});
test('admin can send and revoke user invitations in User Management',async({page})=>{
 const pendingInvites=[];
 await page.addInitScript(()=>localStorage.setItem('mmi_tutorial_seen','true'));
 await page.addInitScript(({id})=>localStorage.setItem('sb-localhost-auth-token',JSON.stringify({access_token:'test-token',refresh_token:'refresh',expires_at:4102444800,expires_in:3600,token_type:'bearer',user:{id,email:'admin@example.com',aud:'authenticated'}})),{id});
 await page.route('http://localhost:54321/**',async route=>{
  const url=new URL(route.request().url());
  const path=url.pathname;
  let body=[];
  if(path.includes('profiles') && url.searchParams.get('id')?.includes('eq.')) {
   body={id,first_name:'Admin',last_name:'User',job_title:'Chief Researcher',access_level:'admin',is_approved:true,licenses:{},projects:[]};
  } else if(path.includes('profiles')) {
   body=[{id,first_name:'Admin',last_name:'User',email:'admin@example.com',job_title:'Chief Researcher',access_level:'admin',is_approved:true,licenses:{},projects:[]}];
  } else if(path.includes('tools')) {
   body=[{id:1,name:'Test equipment',category:'Metrology',status:'up',license_req:true}];
  } else if(path.includes('user_invitations')) {
   body=[...pendingInvites];
  } else if(path.includes('functions/v1/invite-user')) {
   const payload=route.request().postDataJSON();
   if(payload.action==='send') {
    const inv={id:'inv-1',email:payload.email,first_name:payload.first_name,last_name:payload.last_name,job_title:payload.job_title,projects:payload.projects||[],status:'pending',expires_at:'2035-01-20T00:00:00Z',last_sent_at:'2035-01-13T00:00:00Z',created_at:'2035-01-13T00:00:00Z'};
    pendingInvites.unshift(inv);
    body={success:true,invitation:inv};
   }
  } else if(path.includes('revoke_user_invitation')) {
   pendingInvites.length=0;
   body={id:'inv-1',status:'revoked'};
  } else if(path.includes('has_calendar_token')) {
   body=false;
  } else if(path.includes('auth/v1/user')) {
   body={id,email:'admin@example.com'};
  }
  await route.fulfill({json:body,headers:{'Access-Control-Allow-Origin':'*'}});
 });
 await page.goto('./?view=users');
 await page.getByRole('button',{name:'Invite User'}).click();
 await page.getByLabel(/Email Address/).fill('new.researcher@example.com');
 await page.getByLabel(/First Name/).fill('Marie');
 await page.getByLabel(/Last Name/).fill('Curie');
 await page.getByLabel(/Job Title/).selectOption('Researcher');
 await page.getByRole('button',{name:'Send Invitation'}).click();
 await expect(page.getByText('Invitation sent to new.researcher@example.com.')).toBeVisible();
 await expect(page.getByText('Pending Invitations (1)')).toBeVisible();
 await page.getByRole('button',{name:'Revoke'}).click();
 await expect(page.getByText('Invitation for new.researcher@example.com revoked.')).toBeVisible();
});
test('invited user can complete setup via invitation link',async({page})=>{
 const token='c'.repeat(64);
 await page.addInitScript(()=>localStorage.setItem('mmi_tutorial_seen','true'));
 await page.route('http://localhost:54321/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  let body={};
  if(path.includes('get_invitation_by_token')) {
   body={id:'inv-2',email:'invited@example.com',first_name:'Grace',last_name:'Hopper',job_title:'Senior Researcher',projects:['Compilers'],expires_at:'2035-01-20T00:00:00Z'};
  } else if(path.includes('functions/v1/invite-user')) {
   const payload=route.request().postDataJSON();
   expect(payload.action).toBe('accept');
   expect(payload.token).toBe(token);
   body={success:true,email:'invited@example.com',userId:id};
  } else if(path.includes('auth/v1/token')) {
   body={access_token:'test-token',refresh_token:'refresh',expires_in:3600,token_type:'bearer',user:{id,email:'invited@example.com',aud:'authenticated'}};
  } else if(path.includes('profiles')) {
   body={id,first_name:'Grace',last_name:'Hopper',job_title:'Senior Researcher',access_level:'user',is_approved:true,licenses:{},projects:['Compilers']};
  } else if(path.includes('tools')) {
   body=[];
  } else if(path.includes('has_calendar_token')) {
   body=false;
  }
  await route.fulfill({json:body,headers:{'Access-Control-Allow-Origin':'*'}});
 });
 await page.goto(`./?invite=${token}`);
 await expect(page.getByRole('heading',{name:'Accept Invitation'})).toBeVisible();
 await expect(page.getByLabel('Email Address')).toHaveValue('invited@example.com');
 await expect(page.getByLabel('First Name')).toHaveValue('Grace');
 await page.getByLabel('Password').fill('SecurePass123!');
 await page.getByRole('button',{name:'Complete Setup & Sign In'}).click();
 await expect(page.getByText('Welcome to MMI-LIMS! Your account is active.')).toBeVisible();
});
test('signup sends emailRedirectTo for the app base URL and confirmation callback lands on pending approval',async({page})=>{
 let signupRedirectTo='';
 await page.route('http://localhost:54321/**',async route=>{
  const url=new URL(route.request().url());
  const path=url.pathname;
  let body={};
  if(path.includes('auth/v1/signup')) {
   signupRedirectTo=url.searchParams.get('redirect_to')||'';
   body={user:{id,email:'new.user@example.com',identities:[{id:'ident-1'}]},session:null};
  } else if(path.includes('auth/v1/user')) {
   body={id,email:'new.user@example.com',aud:'authenticated'};
  } else if(path.includes('profiles')) {
   body={id,first_name:'Ada',last_name:'Lovelace',job_title:'Researcher',access_level:'user',is_approved:false,licenses:{},projects:[]};
  }
  await route.fulfill({json:body,headers:{'Access-Control-Allow-Origin':'*'}});
 });
 await page.goto('./');
 await page.getByRole('button',{name:'Need an account? Sign Up'}).click();
 await page.getByLabel('First Name').fill('Ada');
 await page.getByLabel('Last Name').fill('Lovelace');
 await page.getByLabel('Job Title').selectOption('Researcher');
 await page.getByLabel('Email Address').fill('new.user@example.com');
 await page.getByLabel('Password').fill('SecurePass123!');
 await page.getByRole('button',{name:'Create Account'}).click();
 await expect(page.getByRole('heading',{name:'Registration Successful!'})).toBeVisible();
 expect(signupRedirectTo).toBe('http://127.0.0.1:4173/MMI-LIMS/');

 await page.goto('about:blank');
 await page.goto('./#access_token=confirm-token&expires_in=3600&refresh_token=confirm-refresh&token_type=bearer&type=signup');
 await expect(page.getByRole('heading',{name:'Account Pending Approval'})).toBeVisible();
 await expect(page.getByText('Ada Lovelace')).toBeVisible();
});
test('404 fallback preserves auth confirmation hash and expired link displays an error alert',async({page})=>{
 await page.goto('./404.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
 await expect(page).toHaveURL('http://127.0.0.1:4173/MMI-LIMS/');
 await expect(page.getByRole('alert')).toContainText('Email link is invalid or has expired');
 await page.getByRole('button',{name:'Dismiss error'}).click();
 await expect(page.getByRole('alert')).toHaveCount(0);
});
test('Equipment List page keeps a single scroll container without document overflow past the viewport', async ({ page }) => {
    const tools = Array.from({ length: 20 }, (_, i) => ({
        id: i + 1,
        name: `Equipment Tool ${i + 1}`,
        category: ['Metrology', 'Characterization', 'Lithography', 'Etching'][i % 4],
        rate_category: ['A', 'B', 'C', 'D'][i % 4],
        location: 'Cleanroom A',
        status: 'up',
        license_req: i % 2 === 0,
    }));

    await session(page, true, { role: 'admin', tools });

    for (const vp of [{ width: 1280, height: 800 }, { width: 1024, height: 768 }]) {
        await page.setViewportSize(vp);
        await page.goto('./?view=tools');
        const toolBtn = page.getByRole('button', { name: 'Equipment Tool 20 details' });
        await expect(toolBtn).toBeVisible();

        const checkInnerVerticalOverflow = async () => {
            const innerOverflows = await page.evaluate(() =>
                Array.from(document.querySelectorAll('div[role="region"], section[aria-label="Equipment filters"] div.overflow-x-auto'))
                    .map(el => ({
                        label: el.getAttribute('aria-label') || el.className,
                        scrollH: el.scrollHeight,
                        clientH: el.clientHeight,
                    }))
                    .filter(m => m.scrollH > m.clientH)
            );
            expect(innerOverflows).toEqual([]);
        };

        await checkInnerVerticalOverflow();
        await toolBtn.click();
        await checkInnerVerticalOverflow();

        const metrics = await page.evaluate(() => {
            const doc = document.documentElement;
            const main = document.querySelector('main');
            return {
                docScrollH: doc.scrollHeight,
                innerH: window.innerHeight,
                docScrollW: doc.scrollWidth,
                innerW: window.innerWidth,
                mainScrollH: main.scrollHeight,
                mainClientH: main.clientHeight,
                mainScrollW: main.scrollWidth,
                mainClientW: main.clientWidth,
            };
        });

        expect(metrics.docScrollH).toBeLessThanOrEqual(metrics.innerH);
        expect(metrics.docScrollW).toBeLessThanOrEqual(metrics.innerW);
        expect(metrics.mainScrollH).toBeGreaterThan(metrics.mainClientH);
        expect(metrics.mainScrollW).toBeLessThanOrEqual(metrics.mainClientW);
    }
});

test('pending action badge only counts items the user is authorized to review', async ({ page }) => {
    const tools = [
        { id: 1, name: 'Unowned Tool', category: 'Metrology', status: 'up', license_req: true, primary_responsible_id: '99999999-9999-9999-9999-999999999999', secondary_responsible_id: null },
        { id: 2, name: 'Owned Tool', category: 'Imaging', status: 'up', license_req: true, primary_responsible_id: id, secondary_responsible_id: null },
    ];
    const pendingOther = {
        id: 501, tool_id: 1, tool_name: 'Unowned Tool', user_id: '22222222-2222-2222-2222-222222222222',
        user_name: 'Other User', project: 'Alpha', date: '2035-02-10', time: '10:00', end_time: '11:00',
        starts_at: '2035-02-10T08:00:00Z', ends_at: '2035-02-10T09:00:00Z', status: 'pending_approval',
        created_at: '2026-11-20T10:00:00Z',
    };
    const pendingOwned = {
        id: 502, tool_id: 2, tool_name: 'Owned Tool', user_id: '22222222-2222-2222-2222-222222222222',
        user_name: 'Other User', project: 'Beta', date: '2035-02-11', time: '10:00', end_time: '11:00',
        starts_at: '2035-02-11T08:00:00Z', ends_at: '2035-02-11T09:00:00Z', status: 'pending_approval',
        created_at: '2026-11-20T11:00:00Z',
    };

    await page.setViewportSize({ width: 1280, height: 800 });
    await session(page, true, { role: 'user', tools, bookings: [pendingOther] });
    await page.goto('./');
    await expect(page.getByRole('button', { name: /pending actions/i })).toHaveCount(0);
    await expect(page.getByText(/1 Pending/i)).toHaveCount(0);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await session(page, true, { role: 'user', tools, bookings: [pendingOther, pendingOwned] });
    await page.goto('./');
    const bell = page.getByRole('button', { name: '1 pending actions' });
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page).toHaveURL(/view=tools/);
    await expect(page.getByRole('button', { name: /Pending Approvals/i })).toContainText('1');
});

test('non-admin tool responsible sees automatic Level III and can update another user license', async ({ page }) => {
    const otherUser = {
        id: '22222222-2222-2222-2222-222222222222',
        first_name: 'Lab',
        last_name: 'Researcher',
        email: 'researcher@example.com',
        job_title: 'PhD Student',
        access_level: 'user',
        is_approved: true,
        licenses: {},
    };
    const selfProfile = {
        id,
        first_name: 'Test',
        last_name: 'Member',
        email: 'a@example.com',
        job_title: 'Scientist',
        access_level: 'user',
        is_approved: true,
        licenses: {},
    };
    const tools = [
        { id: 1, name: 'Unowned Tool', category: 'Metrology', status: 'up', license_req: true, primary_responsible_id: '99999999-9999-9999-9999-999999999999', secondary_responsible_id: null },
        { id: 2, name: 'Owned Tool', category: 'Imaging', status: 'up', license_req: true, primary_responsible_id: id, secondary_responsible_id: null },
    ];

    let savedLicense = null;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('mmi_tutorial_seen', 'true'));
    await page.addInitScript(({ id }) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: 'test-token', refresh_token: 'refresh', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: { id, email: 'a@example.com', aud: 'authenticated' } })), { id });
    await page.route('http://localhost:54321/**', async route => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        let body = [];
        if (path.includes('profiles')) {
            const single = route.request().headers().accept?.includes('vnd.pgrst.object');
            body = single ? selfProfile : [selfProfile, otherUser];
        } else if (path.includes('/rest/v1/user_tool_licenses')) {
            body = [];
        } else if (path.includes('tools')) {
            body = tools;
        } else if (path.includes('set_user_tool_license')) {
            savedLicense = route.request().postDataJSON();
            body = { licenses: { 2: savedLicense.p_level }, license: { user_id: savedLicense.p_user_id, tool_id: savedLicense.p_tool_id, level: savedLicense.p_level, granted_at: new Date().toISOString(), expires_at: null, granted_by: id, updated_at: new Date().toISOString() } };
        } else if (path.includes('has_calendar_token')) {
            body = false;
        } else if (path.includes('auth/v1/user')) {
            body = { id, email: 'a@example.com' };
        }
        await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
    });

    await page.goto('./?view=tools');
    await expect(page.getByRole('region', { name: 'My Authorized Equipment' }).getByText('Level III: Responsible')).toBeVisible();

    // Unowned tool does NOT expose Manage Licenses
    await page.getByRole('button', { name: 'Unowned Tool details', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Manage Licenses' })).toHaveCount(0);

    // Owned tool exposes Manage Licenses and allows updating another user
    await page.getByRole('button', { name: 'Owned Tool details', exact: true }).click();
    await page.getByRole('button', { name: 'Manage Licenses' }).click();

    const dialog = page.getByRole('dialog', { name: /Manage Licenses/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Tool Responsible · Auto Level III')).toBeVisible();

    const otherRow = dialog.getByRole('listitem').filter({ hasText: 'Lab Researcher' });
    await otherRow.getByRole('button', { name: 'Level III', exact: true }).click();
    await expect.poll(() => savedLicense).toMatchObject({
        p_user_id: otherUser.id,
        p_tool_id: 2,
        p_level: 'level_3',
    });
});

test('admin can promote and demote other approved users with confirmation, but cannot alter self, super-admin, or unapproved users',async({page})=>{
 const member={id:'22222222-2222-2222-2222-222222222222',first_name:'Lab',last_name:'Member',email:'member@example.com',access_level:'user',is_approved:true,is_super_admin:false,licenses:{},projects:[]};
 const pending={id:'33333333-3333-3333-3333-333333333333',first_name:'Pending',last_name:'User',email:'pending@example.com',access_level:'user',is_approved:false,is_super_admin:false,licenses:{},projects:[]};
 const superAdmin={id:'44444444-4444-4444-4444-444444444444',first_name:'Primary',last_name:'Lead',email:'superadmin@example.com',access_level:'admin',is_approved:true,is_super_admin:true,licenses:{},projects:[]};
 const selfAdmin={id,first_name:'Test',last_name:'Member',email:'a@example.com',access_level:'admin',is_approved:true,is_super_admin:false,licenses:{'1':'level_3'},projects:[]};
 await session(page,true,{role:'admin',users:[selfAdmin,member,pending,superAdmin]});
 const rpcCalls=[];
 await page.route('**/rpc/set_user_access_level',async route=>{
  const payload=route.request().postDataJSON();
  rpcCalls.push(payload);
  await route.fulfill({json:{id:payload.p_user_id,access_level:payload.p_access_level,is_approved:true}});
 });
 await page.goto('./?view=users');

 const rows=page.locator('tbody tr');
 // Self admin cannot change own role
 await rows.nth(0).getByRole('button',{name:'Manage Access'}).click();
 await expect(page.getByText('You cannot change your own administrator role.')).toBeVisible();
 await expect(page.getByRole('button',{name:/Make Admin|Remove Admin/})).toHaveCount(0);

 // Pending user cannot be made admin before approval
 await rows.nth(2).getByRole('button',{name:'Manage Access'}).click();
 await expect(page.getByText('Approve this account before granting administrator access.')).toBeVisible();
 await expect(page.getByRole('button',{name:/Make Admin|Remove Admin/})).toHaveCount(0);

 // Super Admin cannot be revoked
 await expect(rows.nth(3)).toContainText('Super Admin');
 await rows.nth(3).getByRole('button',{name:'Manage Access'}).click();
 await expect(page.getByText('Permanent Super Admin account. Administrator privileges cannot be revoked.')).toBeVisible();
 await expect(page.getByRole('button',{name:/Make Admin|Remove Admin/})).toHaveCount(0);

 // Approved user can be promoted after confirmation
 await rows.nth(1).getByRole('button',{name:'Manage Access'}).click();
 await page.getByRole('button',{name:'Make Admin'}).click();
 const confirmDialog=page.getByRole('dialog',{name:'Grant Administrator Access?'});
 await expect(confirmDialog).toBeVisible();
 await confirmDialog.getByRole('button',{name:'Cancel'}).click();
 expect(rpcCalls).toHaveLength(0);

 await page.getByRole('button',{name:'Make Admin'}).click();
 await page.getByRole('dialog',{name:'Grant Administrator Access?'}).getByRole('button',{name:'Confirm'}).click();
 await expect(page.getByText('Lab Member is now an administrator.')).toBeVisible();
 expect(rpcCalls[0]).toEqual({p_user_id:member.id,p_access_level:'admin'});
 await expect(rows.nth(1)).toContainText('admin');

 // Can also remove admin access with confirmation
 await page.getByRole('button',{name:'Remove Admin'}).click();
 await page.getByRole('dialog',{name:'Remove Administrator Access?'}).getByRole('button',{name:'Confirm'}).click();
 await expect(page.getByText('Administrator access removed for Lab Member.')).toBeVisible();
 expect(rpcCalls[1]).toEqual({p_user_id:member.id,p_access_level:'user'});
 await expect(rows.nth(1)).toContainText('user');
});

test('user can finish an active confirmed booking early with optional broadcast notification', async ({ page }) => {
    const fmtDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit', day: '2-digit' });
    const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vilnius', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const nowMs = Date.now();
    const startMs = nowMs - 60 * 60 * 1000;
    const endMs = nowMs + 2 * 60 * 60 * 1000;
    const activeBooking = {
        id: 101,
        tool_id: 1,
        tool_name: 'Test equipment',
        user_id: id,
        user_name: 'Test Member',
        project: 'General',
        date: fmtDate.format(startMs),
        time: fmtTime.format(startMs),
        end_time: fmtTime.format(endMs),
        starts_at: new Date(startMs).toISOString(),
        ends_at: new Date(endMs).toISOString(),
        status: 'confirmed',
        created_at: new Date(startMs - 60 * 60 * 1000).toISOString(),
    };
    const bookingRows = [activeBooking];
    await session(page, true, { bookings: bookingRows });

    let finishEarlyPayload = null;
    let releasedFrom = '';
    await page.route('**/rpc/finish_booking_early', async route => {
        expect(route.request().method()).toBe('POST');
        finishEarlyPayload = route.request().postDataJSON();
        const roundedMs = Math.floor(Date.now() / 1800000) * 1800000 + 1800000;
        releasedFrom = fmtTime.format(roundedMs);
        const updatedBooking = {
            ...activeBooking,
            end_time: releasedFrom,
            ends_at: new Date(roundedMs).toISOString(),
        };
        bookingRows[0] = updatedBooking;
        await route.fulfill({
            json: {
                booking: updatedBooking,
                cancellation_event_id: null,
                released_from: releasedFrom,
                released_until: activeBooking.end_time,
            },
            headers: { 'Access-Control-Allow-Origin': '*' },
        });
    });

    await page.goto('./');
    const finishBtn = page.getByRole('button', { name: 'Finish Early' });
    await expect(finishBtn).toBeVisible();
    await finishBtn.click();

    const dialog = page.getByRole('dialog', { name: 'Finish Session Early' });
    await expect(dialog).toBeVisible();
    const broadcastCheckbox = dialog.getByRole('checkbox', { name: /Also notify all licensed users/i });
    await expect(broadcastCheckbox).toBeVisible();
    await expect(broadcastCheckbox).not.toBeChecked();
    await broadcastCheckbox.check();
    await Promise.all([
        page.waitForResponse('**/rpc/finish_booking_early'),
        dialog.getByRole('button', { name: 'Confirm' }).click(),
    ]);

    expect(finishEarlyPayload).toEqual({ p_ids: [101], p_notify_licensed: true });
    await expect(page.getByText(`Session finished early. Freed ${releasedFrom} – ${activeBooking.end_time}.`)).toBeVisible();
    await expect(page.getByText(`${activeBooking.time} – ${releasedFrom}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish Early' })).toHaveCount(0);
});

test('eligible user can toggle slot watch on and off in BookingModal', async ({ page }) => {
    await session(page, true);
    let watches = [];
    const watchPosts = [];
    const watchDeletes = [];

    await page.route('**/rest/v1/slot_watches*', async route => {
        const method = route.request().method();
        if (method === 'GET') {
            await route.fulfill({ json: watches, headers: { 'Access-Control-Allow-Origin': '*' } });
        } else if (method === 'POST') {
            const payload = route.request().postDataJSON();
            watchPosts.push(payload);
            const record = { id: 501, ...payload, created_at: new Date().toISOString() };
            watches = [record];
            await route.fulfill({ json: record, headers: { 'Access-Control-Allow-Origin': '*' } });
        } else if (method === 'DELETE') {
            watchDeletes.push(new URL(route.request().url()).search);
            watches = [];
            await route.fulfill({ json: [], headers: { 'Access-Control-Allow-Origin': '*' } });
        } else {
            await route.fallback();
        }
    });

    await page.goto('./?view=tools');
    await page.getByRole('button', { name: /^Book$/ }).first().click();

    const watchDate = '2035-01-15';
    await page.getByLabel('Date', { exact: true }).fill(watchDate);

    const watchBtn = page.getByRole('button', { name: 'Notify me if a slot opens' });
    await expect(watchBtn).toBeVisible();
    await Promise.all([
        page.waitForResponse(r => r.url().includes('/rest/v1/slot_watches') && r.request().method() === 'POST'),
        watchBtn.click(),
    ]);

    expect(watchPosts).toEqual([{ user_id: id, tool_id: 1, watch_date: watchDate }]);
    const watchingBtn = page.getByRole('button', { name: `Watching ${watchDate} (Click to stop)` });
    await expect(watchingBtn).toBeVisible();
    await expect(watchingBtn).toHaveAttribute('aria-pressed', 'true');

    await Promise.all([
        page.waitForResponse(r => r.url().includes('/rest/v1/slot_watches') && r.request().method() === 'DELETE'),
        watchingBtn.click(),
    ]);
    expect(watchDeletes).toHaveLength(1);
    expect(watchDeletes[0]).toContain(`watch_date=eq.${watchDate}`);
    await expect(page.getByRole('button', { name: 'Notify me if a slot opens' })).toBeVisible();
});

test('admin sees expired Level III license badge and can recertify for 1 year in User Management', async ({ page }) => {
    const member = {
        id: '22222222-2222-2222-2222-222222222222',
        first_name: 'Lab',
        last_name: 'Member',
        access_level: 'user',
        is_approved: true,
        licenses: { '7': 'level_3' },
        projects: [],
    };
    const tools = [
        { id: 7, name: 'Beta', category: 'Imaging', status: 'up', license_req: true },
    ];
    const expiredLicense = {
        user_id: member.id,
        tool_id: 7,
        level: 'level_3',
        granted_at: '2024-01-01T00:00:00Z',
        expires_at: '2024-06-01T23:59:59Z',
        granted_by: id,
        updated_at: '2024-01-01T00:00:00Z',
    };
    await session(page, true, { role: 'admin', users: [member], tools, userToolLicenses: [expiredLicense] });

    const nextExpiryDate = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    let recertifyPayload = null;
    await page.route('**/rpc/recertify_user_tool_license', async route => {
        expect(route.request().method()).toBe('POST');
        recertifyPayload = route.request().postDataJSON();
        await route.fulfill({
            json: {
                license: {
                    ...expiredLicense,
                    expires_at: `${nextExpiryDate}T23:59:59Z`,
                    updated_at: new Date().toISOString(),
                },
            },
            headers: { 'Access-Control-Allow-Origin': '*' },
        });
    });

    await page.goto('./?view=users');
    await page.getByRole('button', { name: 'Manage Access' }).click();

    const betaRow = page.getByRole('list', { name: 'Equipment licenses' }).getByRole('listitem').filter({ hasText: 'Beta' });
    await expect(betaRow.getByText('Expired → Level II')).toBeVisible();

    await Promise.all([
        page.waitForResponse('**/rpc/recertify_user_tool_license'),
        betaRow.getByRole('button', { name: 'Recertify (+1 yr)' }).click(),
    ]);
    expect(recertifyPayload).toEqual({ p_user_id: member.id, p_tool_id: 7, p_expires_at: null });
    await expect(page.getByText('License recertified for 1 year.')).toBeVisible();
    await expect(betaRow.getByText('Expired → Level II')).toHaveCount(0);
    await expect(betaRow.getByText(`Exp ${nextExpiryDate}`)).toBeVisible();
    await expect(betaRow.getByLabel('Expiry date for Beta')).toHaveValue(nextExpiryDate);
});

test('admin can configure per-tool booking quotas in Infrastructure Management', async ({ page }) => {
    const tools = [
        { id: 1, name: 'Test equipment', category: 'Metrology', rate_category: 'A', location: 'Cleanroom A', status: 'up', license_req: true },
    ];
    await session(page, true, { role: 'admin', tools });

    let patchPayload = null;
    await page.route('**/rest/v1/tools*', async route => {
        if (route.request().method() === 'PATCH') {
            patchPayload = route.request().postDataJSON();
            await route.fulfill({
                json: { ...tools[0], ...patchPayload },
                headers: { 'Access-Control-Allow-Origin': '*' },
            });
        } else {
            await route.fallback();
        }
    });

    await page.goto('./?view=infrastructure');
    await page.getByRole('button', { name: 'Edit Test equipment' }).click();

    const dialog = page.getByRole('dialog', { name: 'Edit Equipment (ID 1)' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Max Hours / Booking').fill('2.5');
    await dialog.getByLabel('Max Advance Days').fill('14');
    await dialog.getByLabel('User Cooldown (Minutes)').fill('60');
    await dialog.getByLabel('Tool Turnaround (Minutes)').fill('30');
    await Promise.all([
        page.waitForResponse(r => r.url().includes('/rest/v1/tools') && r.request().method() === 'PATCH'),
        dialog.getByRole('button', { name: 'Save Changes' }).click(),
    ]);

    expect(patchPayload).toMatchObject({
        max_hours_per_booking: 2.5,
        max_advance_days: 14,
        cooldown_minutes: 60,
        turnaround_minutes: 30,
    });
    await expect(page.getByText('Updated "Test equipment" successfully!')).toBeVisible();

    const tableRegion = page.getByRole('region', { name: 'Laboratory infrastructure table' });
    await expect(tableRegion.getByText('Max 2.5h')).toBeVisible();
    await expect(tableRegion.getByText('14d ahead')).toBeVisible();
    await expect(tableRegion.getByText('60m cooldown')).toBeVisible();
    await expect(tableRegion.getByText('30m turnaround')).toBeVisible();
});
