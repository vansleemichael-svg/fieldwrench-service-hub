
create or replace function public.can_access_media(_name text) returns boolean language plpgsql stable security definer set search_path=public as $$
declare parts text[] := string_to_array(_name,'/');
begin
  if public.is_staff(auth.uid()) then return true; end if;
  if parts[1]='wo' then return public.tech_can_see_wo(parts[2]::uuid); end if;
  if parts[1]='equipment' then return exists(select 1 from equipment e where e.id=parts[2]::uuid and public.can_see_location(e.location_id)); end if;
  return false;
exception when others then return false;
end $$;
create policy "media read" on storage.objects for select to authenticated using (bucket_id='field-media' and public.can_access_media(name));
create policy "media insert" on storage.objects for insert to authenticated with check (bucket_id='field-media' and public.can_access_media(name));
create policy "media delete" on storage.objects for delete to authenticated using (bucket_id='field-media' and public.can_access_media(name));

insert into public.employees(id, full_name, email, phone, color, skills, is_demo) values
 ('00000000-0000-0000-0000-0000000000e1','Marcus Reed','marcus@demo.example','(555) 310-1001','#2563eb','{"Diagnostics","Heat pumps","EPA 608"}',true),
 ('00000000-0000-0000-0000-0000000000e2','Ana Delgado','ana@demo.example','(555) 310-1002','#059669','{"Install","Ductwork"}',true),
 ('00000000-0000-0000-0000-0000000000e3','Tyler Brooks','tyler@demo.example','(555) 310-1003','#d97706','{"Maintenance","Boilers"}',true),
 ('00000000-0000-0000-0000-0000000000e4','Priya Shah','priya@demo.example','(555) 310-1004','#db2777','{"Commercial RTU","Controls"}',true);

insert into public.job_groups(id,name,color,default_description,default_instructions,default_checklist,default_duration_min,default_priority,is_demo) values
 ('00000000-0000-0000-0000-0000000000d1','Service Call','#2563eb','Diagnose and repair reported HVAC issue.','Confirm the complaint with the customer before starting. Check thermostat, filter, breakers and disconnect. Record pressures and temps. Quote repairs before proceeding.','{"Verify complaint with customer","Check thermostat & filter","Record supply/return temps","Record refrigerant pressures","Review findings with customer"}',90,'normal',true),
 ('00000000-0000-0000-0000-0000000000d2','Maintenance','#059669','Seasonal preventive maintenance.','Perform full 21-point tune-up. Replace filter if supplied. Clean condenser coil. Photograph data plates if not on file.','{"Replace filter","Clean condenser coil","Check capacitor µF","Check amp draw","Flush condensate line","Inspect heat exchanger"}',60,'low',true),
 ('00000000-0000-0000-0000-0000000000d3','Install','#7c3aed','New equipment installation.','Verify equipment model numbers on delivery. Protect floors. Pull permit sticker. Commission system and photograph completed install.','{"Verify delivered equipment","Floor protection down","Set equipment & line set","Pressure test & evacuate","Commission & record readings","Customer walkthrough"}',480,'normal',true),
 ('00000000-0000-0000-0000-0000000000d4','Callback','#dc2626','Return visit on prior work.','Review the previous work order before arrival. No service-call charge on warranty callbacks.','{"Review prior work order","Identify root cause","Document corrective action"}',60,'high',true);

insert into public.price_book_items(id,category,name,part_number,unit,cost,price,tier_prices,taxable,is_demo) values
 ('00000000-0000-0000-0000-00000000a001','service_call','Residential Service Call','SC-RES','ea',0,89,array[89,149,179,229],false,true),
 ('00000000-0000-0000-0000-00000000a002','service_call','Commercial Service Call','SC-COM','ea',0,129,array[129,199,239,289],false,true),
 ('00000000-0000-0000-0000-00000000a003','service_call','Diagnostic Fee – Second Visit','SC-DIAG2','ea',0,59,array[59,99,119,149],false,true),
 ('00000000-0000-0000-0000-00000000a004','service_call','Emergency Dispatch','SC-EMER','ea',0,149,array[149,229,269,329],false,true),
 ('00000000-0000-0000-0000-00000000b001','labor','Technician Labor','LAB-TECH','hr',38,125,array[125,187.5,200,250],false,true),
 ('00000000-0000-0000-0000-00000000b002','labor','Helper Labor','LAB-HELP','hr',22,75,array[75,112.5,120,150],false,true),
 ('00000000-0000-0000-0000-00000000b003','labor','Install Crew Labor','LAB-INST','hr',55,165,array[165,247.5,264,330],false,true),
 ('00000000-0000-0000-0000-00000000b004','labor','Commercial Technician Labor','LAB-COM','hr',45,145,array[145,217.5,232,290],false,true);

insert into public.price_book_items(category,name,part_number,unit,cost,price,taxable,is_demo) values
 ('material','Run Capacitor 45/5 µF 440V','CAP-4505','ea',9.5,65,true,true),
 ('material','Run Capacitor 35/5 µF 440V','CAP-3505','ea',8.9,59,true,true),
 ('material','Contactor 1-Pole 30A 24V','CON-1P30','ea',11,79,true,true),
 ('material','Contactor 2-Pole 40A 24V','CON-2P40','ea',16,95,true,true),
 ('material','Hard Start Kit','HSK-5','ea',24,149,true,true),
 ('material','Pleated Filter 16x25x1 MERV 11','FLT-16251','ea',6,22,true,true),
 ('material','Pleated Filter 20x25x4 MERV 13','FLT-20254','ea',18,59,true,true),
 ('material','R-410A Refrigerant','REF-410A','lb',14,85,true,true),
 ('material','R-454B Refrigerant','REF-454B','lb',22,110,true,true),
 ('material','Condensate Pump 120V','CPMP-120','ea',48,215,true,true),
 ('material','Flame Sensor – Universal','FS-UNIV','ea',7,69,true,true),
 ('material','Hot Surface Igniter','HSI-271','ea',18,145,true,true),
 ('material','Thermostat – Programmable WiFi','TSTAT-WIFI','ea',92,325,true,true),
 ('material','Float Switch','FLT-SW','ea',14,89,true,true),
 ('other','Trip Charge – Out of Area','TRIP-OOA','ea',0,45,false,true),
 ('other','Equipment Disposal Fee','DISP-EQ','ea',0,95,false,true);

insert into public.price_book_items(category,name,part_number,unit,cost,price,taxable,is_demo)
select 'motor',
  t.kind||' Motor '||h.hp||' HP '||r.rpm||' RPM '||v.volt||'V',
  t.code||'-'||replace(h.hp,'/','')||'-'||r.rpm||'-'||v.volt,
  'ea',
  round((t.base + h.mult*40 + case when v.volt='460' then 25 else 0 end)::numeric,2),
  round(((t.base + h.mult*40 + case when v.volt='460' then 25 else 0 end)*2.6)::numeric,2),
  true, true
from (values ('Condenser Fan','CFM',38),('Blower PSC','BLW',52),('ECM Blower','ECM',210),('Inducer Draft','IND',85)) t(kind,code,base)
cross join (values ('1/6',0.5),('1/4',0.8),('1/3',1),('1/2',1.5),('3/4',2.2),('1',3)) h(hp,mult)
cross join (values (825),(1075)) r(rpm)
cross join (values ('208-230'),('460')) v(volt)
where not (t.code='IND' and v.volt='460');

insert into public.job_group_line_items(job_group_id, price_book_item_id, description, line_type, qty, unit_price) values
 ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-00000000a001','Residential Service Call','service_call',1,89),
 ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-00000000b001','Technician Labor','labor',1,125),
 ('00000000-0000-0000-0000-0000000000d3','00000000-0000-0000-0000-00000000b003','Install Crew Labor','labor',8,165);

insert into public.customers(id,kind,name,company,phone,email,billing_address,billing_city,billing_state,billing_zip,notes,tags,is_demo) values
 ('00000000-0000-0000-0000-0000000000c1','residential','Linda Hargrove',null,'(555) 482-1190','linda.h@demo.example','418 Maple Ridge Dr','Springfield','IL','62704','Prefers text before arrival.','{"Maintenance plan"}',true),
 ('00000000-0000-0000-0000-0000000000c2','commercial','Dave Kowalski','Brightside Dental Group','(555) 771-3020','facilities@brightside.example','90 Commerce Plaza, Ste 200','Springfield','IL','62701','Net 30. Service before 8am or after 5pm only.','{"Commercial","Net 30"}',true),
 ('00000000-0000-0000-0000-0000000000c3','residential','James & Maria Ortiz',null,'(555) 233-8841','ortiz.family@demo.example','27 Birchwood Ct','Chatham','IL','62629',null,'{}',true),
 ('00000000-0000-0000-0000-0000000000c4','residential','Robert Chen',null,'(555) 610-4477','rchen@demo.example','1550 Lakeview Blvd','Springfield','IL','62711','New customer – referred by Hargrove.','{"New"}',true),
 ('00000000-0000-0000-0000-0000000000c5','commercial','Sandra Willis','Oak Street Bistro','(555) 901-2266','sandra@oakbistro.example','312 Oak St','Springfield','IL','62702','Walk-in cooler is on separate contract.','{"Commercial","Restaurant"}',true);

insert into public.locations(id,customer_id,label,address,city,state,zip,access_notes,pets,directions,is_demo) values
 ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000c1','Home','418 Maple Ridge Dr','Springfield','IL','62704','Side gate code 4417. Furnace in basement.','Friendly golden retriever',null,true),
 ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000c2','Main Office','90 Commerce Plaza','Springfield','IL','62701','Check in at front desk. Roof access via rear ladder, key at desk.',null,'Rear lot, loading dock B.',true),
 ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000c2','West Clinic','2201 W Wabash Ave','Springfield','IL','62704','Mechanical room behind suite 4.',null,null,true),
 ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000c3','Home','27 Birchwood Ct','Chatham','IL','62629','Attic access in master closet.','Two cats – keep doors closed',null,true),
 ('00000000-0000-0000-0000-0000000000b5','00000000-0000-0000-0000-0000000000c4','Home','1550 Lakeview Blvd','Springfield','IL','62711',null,null,'Gated community – call on arrival.',true),
 ('00000000-0000-0000-0000-0000000000b6','00000000-0000-0000-0000-0000000000c5','Restaurant','312 Oak St','Springfield','IL','62702','Use alley entrance. Do not interrupt lunch rush 11–2.',null,null,true);

insert into public.equipment(id,location_id,equipment_type,manufacturer,model,serial,install_date,warranty_expires,refrigerant,capacity,status,is_demo) values
 ('00000000-0000-0000-0000-000000000f01','00000000-0000-0000-0000-0000000000b1','Condenser','Trane','4TTR6036J1000A','21351X9AF','2019-05-14','2029-05-14','R-410A','3 ton','active',true),
 ('00000000-0000-0000-0000-000000000f02','00000000-0000-0000-0000-0000000000b1','Furnace','Trane','S9V2B080U4PSA','20431N7GU','2019-05-14','2029-05-14',null,'80,000 BTU','active',true),
 ('00000000-0000-0000-0000-000000000f03','00000000-0000-0000-0000-0000000000b2','Rooftop Unit','Carrier','48TCED08A2A5','4618G20311','2016-08-01','2021-08-01','R-410A','7.5 ton','active',true),
 ('00000000-0000-0000-0000-000000000f04','00000000-0000-0000-0000-0000000000b2','Rooftop Unit','Carrier','48TCED06A2A5','4618G20388','2016-08-01','2021-08-01','R-410A','5 ton','active',true),
 ('00000000-0000-0000-0000-000000000f05','00000000-0000-0000-0000-0000000000b3','Split System','Lennox','XC21-048-230','1919K04512','2020-03-10','2030-03-10','R-410A','4 ton','active',true),
 ('00000000-0000-0000-0000-000000000f06','00000000-0000-0000-0000-0000000000b4','Heat Pump','Goodman','GSZ140361','1802345678','2018-06-22','2028-06-22','R-410A','3 ton','active',true),
 ('00000000-0000-0000-0000-000000000f07','00000000-0000-0000-0000-0000000000b4','Air Handler','Goodman','AVPTC37C14','1802398765','2018-06-22','2028-06-22',null,'3 ton','active',true),
 ('00000000-0000-0000-0000-000000000f08','00000000-0000-0000-0000-0000000000b6','Rooftop Unit','York','ZF078N15N2A','N1H4567890','2014-04-02','2019-04-02','R-410A','6.5 ton','active',true);

insert into public.work_orders(id,customer_id,location_id,job_group_id,status,priority,description,tech_instructions,office_notes,checklist,scheduled_date,scheduled_start,scheduled_end,duration_min,sort_order,is_demo) values
 ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000d2','dispatched','low','Fall furnace tune-up (maintenance plan).','Perform full 21-point tune-up. Replace filter if supplied. Clean condenser coil.','Plan visit 2 of 2.','[{"label":"Replace filter","done":false},{"label":"Check capacitor µF","done":false},{"label":"Inspect heat exchanger","done":false}]',current_date,(current_date+time '08:00') at time zone 'America/Chicago',(current_date+time '09:00') at time zone 'America/Chicago',60,0,true),
 ('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000c3','00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000d1','scheduled','high','No heat – heat pump running but blowing cold air.','Confirm the complaint with the customer before starting. Check defrost board and reversing valve.',null,'[{"label":"Verify complaint with customer","done":false},{"label":"Record refrigerant pressures","done":false}]',current_date,(current_date+time '09:00') at time zone 'America/Chicago',(current_date+time '10:30') at time zone 'America/Chicago',90,1,true),
 ('00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000d1','in_progress','high','RTU-2 not cooling, front office warm.','Roof access via rear ladder. Check economizer and compressor.','Customer PO #BR-2291','[]',current_date,(current_date+time '08:00') at time zone 'America/Chicago',(current_date+time '09:30') at time zone 'America/Chicago',90,0,true),
 ('00000000-0000-0000-0000-0000000000f4','00000000-0000-0000-0000-0000000000c5','00000000-0000-0000-0000-0000000000b6','00000000-0000-0000-0000-0000000000d2','scheduled','normal','Quarterly RTU maintenance.','Avoid 11–2 lunch rush. Change belts and filters.',null,'[]',current_date,(current_date+time '09:30') at time zone 'America/Chicago',(current_date+time '10:30') at time zone 'America/Chicago',60,1,true),
 ('00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000c4','00000000-0000-0000-0000-0000000000b5','00000000-0000-0000-0000-0000000000d3','scheduled','normal','Install 3-ton heat pump split system.','Verify equipment model numbers on delivery. Protect floors.','Equipment delivered yesterday.','[]',current_date,(current_date+time '08:00') at time zone 'America/Chicago',(current_date+time '16:00') at time zone 'America/Chicago',480,0,true),
 ('00000000-0000-0000-0000-0000000000f6','00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-0000000000d4','scheduled','high','Callback – condensate leak after last week''s repair.','Review the previous work order before arrival.',null,'[]',current_date,(current_date+time '08:00') at time zone 'America/Chicago',(current_date+time '09:00') at time zone 'America/Chicago',60,0,true),
 ('00000000-0000-0000-0000-0000000000f7','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000d1','unscheduled','normal','Thermostat intermittently loses WiFi.',null,'Customer flexible any afternoon.','[]',null,null,null,90,0,true),
 ('00000000-0000-0000-0000-0000000000f8','00000000-0000-0000-0000-0000000000c5','00000000-0000-0000-0000-0000000000b6','00000000-0000-0000-0000-0000000000d1','unscheduled','emergency','Kitchen make-up air unit tripping breaker.',null,'Call Sandra before arrival.','[]',null,null,null,90,0,true),
 ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-0000000000c3','00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-0000000000d2','completed','low','Spring A/C maintenance.','','','[]',current_date - 180,(current_date - 180 + time '09:00') at time zone 'America/Chicago',(current_date - 180 + time '10:00') at time zone 'America/Chicago',60,0,true),
 ('00000000-0000-0000-0000-0000000000fa','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000d1','invoiced','normal','A/C not cooling – failed run capacitor.','','','[]',current_date - 95,(current_date - 95 + time '13:00') at time zone 'America/Chicago',(current_date - 95 + time '14:30') at time zone 'America/Chicago',90,0,true);

update public.work_orders set completed_at = scheduled_end, completion_notes = 'Cleaned coils, replaced filter, system operating normally. Superheat 11°F.' where id='00000000-0000-0000-0000-0000000000f9';
update public.work_orders set completed_at = scheduled_end, completion_notes = 'Replaced 45/5 µF run capacitor (tested 31 µF). Verified amp draw within spec.' where id='00000000-0000-0000-0000-0000000000fa';

insert into public.work_order_assignments(work_order_id,employee_id,is_lead) values
 ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000e1',true),
 ('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000e1',true),
 ('00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-0000000000e4',true),
 ('00000000-0000-0000-0000-0000000000f4','00000000-0000-0000-0000-0000000000e4',true),
 ('00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000e2',true),
 ('00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000e3',false),
 ('00000000-0000-0000-0000-0000000000f6','00000000-0000-0000-0000-0000000000e3',true),
 ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-0000000000e3',true),
 ('00000000-0000-0000-0000-0000000000fa','00000000-0000-0000-0000-0000000000e1',true);

insert into public.work_order_equipment(work_order_id,equipment_id) values
 ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000f02'),
 ('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-000000000f06'),
 ('00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-000000000f04'),
 ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-000000000f06'),
 ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-000000000f07'),
 ('00000000-0000-0000-0000-0000000000fa','00000000-0000-0000-0000-000000000f01');

insert into public.work_order_line_items(work_order_id,price_book_item_id,line_type,tier,description,qty,unit_price,unit_cost,taxable) values
 ('00000000-0000-0000-0000-0000000000fa','00000000-0000-0000-0000-00000000a001','service_call',1,'Residential Service Call',1,89,0,false),
 ('00000000-0000-0000-0000-0000000000fa',null,'material',null,'Run Capacitor 45/5 µF 440V',1,65,9.5,true),
 ('00000000-0000-0000-0000-0000000000fa','00000000-0000-0000-0000-00000000b001','labor',1,'Technician Labor',1,125,38,false),
 ('00000000-0000-0000-0000-0000000000f9','00000000-0000-0000-0000-00000000b001','labor',1,'Technician Labor',1,125,38,false),
 ('00000000-0000-0000-0000-0000000000f9',null,'material',null,'Pleated Filter 16x25x1 MERV 11',1,22,6,true),
 ('00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-00000000a002','service_call',1,'Commercial Service Call',1,129,0,false);

insert into public.invoices(work_order_id,customer_id,status,subtotal,tax,total,amount_paid,issued_at)
values ('00000000-0000-0000-0000-0000000000fa','00000000-0000-0000-0000-0000000000c1','paid',279,4.71,283.71,283.71,current_date-95);
