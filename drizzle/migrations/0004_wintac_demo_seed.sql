
insert into public.price_levels(id,name,sort,is_default,is_demo) values
 ('00000000-0000-0000-0000-0000000001a1','Standard',1,true,true),
 ('00000000-0000-0000-0000-0000000001a2','Subscriber (RSN)',2,false,true),
 ('00000000-0000-0000-0000-0000000001a3','After-hours',3,false,true),
 ('00000000-0000-0000-0000-0000000001a4','Contract',4,false,true);

insert into public.status_codes(code,label,color,maps_to,sort) values
 ('O','Open','#2563eb','scheduled',1),('!','Needs attention','#ea580c','scheduled',2),('U','Unscheduled','#64748b','unscheduled',3),
 ('D','Dispatched','#7c3aed','dispatched',4),('R','En route','#0891b2','en_route',5),('W','Working','#ca8a04','in_progress',6),
 ('H','On hold','#dc2626','on_hold',7),('C','Complete','#16a34a','completed',8),('I','Invoiced','#0f766e','invoiced',9),('X','Cancelled','#94a3b8','cancelled',10);
insert into public.summaries(name,sort) values ('NO COOLING',1),('NO HEAT',2),('WALK-IN COOLER WARM',3),('FREEZER NOT HOLDING TEMP',4),('ICE MACHINE NOT MAKING ICE',5),('PREVENTIVE MAINTENANCE',6),('LEAK SEARCH',7),('EQUIPMENT INSTALL',8),('CALL BACK',9);
insert into public.project_managers(name,email,sort) values ('Gary Lindqvist','gary@example.com',1),('Renee Watts','renee@example.com',2),('Omar Castillo','omar@example.com',3);
insert into public.payment_references(name,sort) values ('ACCT CREDIT',1),('BAD DEBT',2),('CASH',3),('CC PYMT',4),('CK#',5),('ELEC PYMT',6);
insert into public.tax_codes(code,name,tax1_rate,tax2_rate,tax3_rate) values ('STD','State + county',0.0625,0.0200,0),('CITY','State + county + city',0.0625,0.0200,0.0100),('EX','Tax exempt',0,0,0);
insert into public.assistant_roles(name,sort) values ('Helper',1),('Apprentice',2),('Journeyman',3),('Installer',4);
insert into public.labor_types(name,sort) values ('Regular',1),('Overtime',2),('Double time',3),('Travel',4);
insert into public.udf_definitions(entity,key,label,field_type,sort) values
 ('work_order','call_back','CALL BACK','checkbox',1),('work_order','dl_warranty','DL WARRANTY','checkbox',2),('work_order','mfc_warranty','MFC WARRANTY','checkbox',3),
 ('work_order','wip_field4','WIP User Field4','text',4),('work_order','wip_field5','WIP User Field5','text',5),
 ('customer','cust_field2','CUST User Field2','text',2),('customer','cust_field3','CUST User Field3','text',3),('customer','cust_field4','CUST User Field4','text',4);

update public.employees set employee_code='101', initials='MR' where id='00000000-0000-0000-0000-0000000000e1';
update public.employees set employee_code='102', initials='AD' where id='00000000-0000-0000-0000-0000000000e2';
update public.employees set employee_code='103', initials='TB' where id='00000000-0000-0000-0000-0000000000e3';
update public.employees set employee_code='104', initials='PS' where id='00000000-0000-0000-0000-0000000000e4';

insert into public.inventory_locations(id,name,kind,employee_id,is_demo) values
 ('00000000-0000-0000-0000-0000000001b0','Main warehouse','warehouse',null,true),
 ('00000000-0000-0000-0000-0000000001b1','Truck 1 – Marcus','truck','00000000-0000-0000-0000-0000000000e1',true),
 ('00000000-0000-0000-0000-0000000001b2','Truck 2 – Ana','truck','00000000-0000-0000-0000-0000000000e2',true),
 ('00000000-0000-0000-0000-0000000001b3','Truck 3 – Tyler','truck','00000000-0000-0000-0000-0000000000e3',true),
 ('00000000-0000-0000-0000-0000000001b4','Truck 4 – Priya','truck','00000000-0000-0000-0000-0000000000e4',true);

insert into public.price_book_items(id,category,name,part_number,unit,cost,price,taxable,is_demo) values
 ('00000000-0000-0000-0000-0000000001c1','service_call','TRIP CHARGE CFA RSN SUBSCRIBER','SRVRSN','EA',0,110,false,true),
 ('00000000-0000-0000-0000-0000000001c2','labor','LABOR CFA RSN SUBSCRIBER','LBRRSN','HR',0,80,false,true),
 ('00000000-0000-0000-0000-0000000001c3','service_call','TRIP CHARGE STANDARD','SRVSTD','EA',0,135,false,true),
 ('00000000-0000-0000-0000-0000000001c4','labor','LABOR REFRIGERATION TECH','LBRREF','HR',0,115,false,true),
 ('00000000-0000-0000-0000-0000000001c5','motor','EVAPORATOR FAN MOTOR 9W 115V','EFM-9W-115','EA',28.5,89,true,true),
 ('00000000-0000-0000-0000-0000000001c6','material','DEFROST TIMER 8145-20','DT-8145','EA',41,129,true,true),
 ('00000000-0000-0000-0000-0000000001c7','material','WALK-IN DOOR GASKET 36x78','GSK-3678','EA',62,175,true,true),
 ('00000000-0000-0000-0000-0000000001c8','material','TXV R-404A 1.5 TON','TXV-404-15','EA',88,245,true,true),
 ('00000000-0000-0000-0000-0000000001c9','material','ICE MACHINE CLEANER 16OZ','IMC-16','EA',9.5,32,true,true),
 ('00000000-0000-0000-0000-0000000001ca','material','R-404A REFRIGERANT','REF-404A','LB',11,48,true,true);

-- price per level: services/labor scale, parts discount for subscribers/contract
insert into public.price_level_prices(item_id, level_id, price)
select i.id, l.id, round(case
  when i.part_number in ('SRVRSN','LBRRSN') then i.price
  when i.category in ('labor','service_call') then i.price * case l.sort when 1 then 1 when 2 then 0.8 when 3 then 1.5 else 0.9 end
  else i.price * case l.sort when 1 then 1 when 2 then 0.9 when 3 then 1 else 0.85 end end, 2)
from public.price_book_items i cross join public.price_levels l;

insert into public.inventory_stock(item_id, location_id, qty)
select i.id, '00000000-0000-0000-0000-0000000001b0', 20 from public.price_book_items i where i.category in ('material','motor');
insert into public.inventory_stock(item_id, location_id, qty)
select i.id, t.id, 3 from public.price_book_items i cross join public.inventory_locations t
where t.kind='truck' and i.category in ('material','motor') and (i.is_demo and (i.part_number like 'CAP%' or i.part_number like 'CON%' or i.id::text like '%01c%'));
update public.price_book_items i set on_hand = coalesce((select sum(qty) from public.inventory_stock s where s.item_id=i.id),0);

-- customers: price levels + Wintac-style fields
update public.customers set price_level_id='00000000-0000-0000-0000-0000000001a1', tax_code_id=(select id from public.tax_codes where code='STD');
update public.customers set cell_phone=phone where cell_phone is null;

insert into public.customers(id,kind,name,first_name,company,phone,office_phone,email,billing_address,billing_city,billing_state,billing_zip,county,account_manager,ref_code,price_level_id,tax_code_id,notes,is_demo) values
 ('00000000-0000-0000-0000-0000000001d1','commercial','Bayside Burger Co.','Tom','Bayside Burger Co.','(555) 201-4400','(555) 201-4400','ap@baysideburger.example','800 Harbor Way','Port Lindell','IL','60911','Lindell','Gary Lindqvist','RSN','00000000-0000-0000-0000-0000000001a2',(select id from public.tax_codes where code='STD'),'RSN subscriber program — use subscriber pricing.',true),
 ('00000000-0000-0000-0000-0000000001d2','commercial','Harbor Lane Bistro','Elena','Harbor Lane Bistro LLC','(555) 318-2290','(555) 318-2290','elena@harborlane.example','45 Harbor Ln','Port Lindell','IL','60912','Lindell','Renee Watts','WALKIN','00000000-0000-0000-0000-0000000001a1',(select id from public.tax_codes where code='CITY'),null,true),
 ('00000000-0000-0000-0000-0000000001d3','commercial','Northgate Grocers','Paul','Northgate Grocers Inc.','(555) 744-1010','(555) 744-1011','facilities@northgate.example','1200 Northgate Rd','Fairbrook','IL','60820','Kane','Gary Lindqvist','CONTRACT','00000000-0000-0000-0000-0000000001a4',(select id from public.tax_codes where code='STD'),'Annual maintenance contract.',true);

insert into public.locations(id,customer_id,label,address,city,state,zip,access_notes,directions,is_demo) values
 ('00000000-0000-0000-0000-0000000001e1','00000000-0000-0000-0000-0000000001d1','Bayside Burger #12 – Harbor Way','800 Harbor Way','Port Lindell','IL','60911','Ask for shift manager. Roof hatch key at front desk.',null,true),
 ('00000000-0000-0000-0000-0000000001e2','00000000-0000-0000-0000-0000000001d1','Bayside Burger #17 – Route 9','4410 State Route 9','Fairbrook','IL','60821','Back door buzzer; deliveries 6–9 AM, avoid lot.',null,true),
 ('00000000-0000-0000-0000-0000000001e3','00000000-0000-0000-0000-0000000001d2','Main kitchen','45 Harbor Ln','Port Lindell','IL','60912','Kitchen entrance in alley.',null,true),
 ('00000000-0000-0000-0000-0000000001e4','00000000-0000-0000-0000-0000000001d3','Northgate – Store 1','1200 Northgate Rd','Fairbrook','IL','60820','Check in at service desk; ladder in receiving.',null,true),
 ('00000000-0000-0000-0000-0000000001e5','00000000-0000-0000-0000-0000000001d3','Northgate – Store 2','77 Mill Pond Dr','Ashby','IL','60830','Rooftop access via stairwell B.',null,true);

insert into public.equipment(id,location_id,equipment_type,manufacturer,model,serial,install_date,refrigerant,capacity,status,is_demo) values
 ('00000000-0000-0000-0000-0000000001f1','00000000-0000-0000-0000-0000000001e1','Walk-in Cooler Condensing Unit','Heatcraft','PTN030H2B','T19K04321','2019-04-11','R-404A','3 HP','active',true),
 ('00000000-0000-0000-0000-0000000001f2','00000000-0000-0000-0000-0000000001e1','Ice Machine','Manitowoc','IYT0500A','1100123456','2021-06-02','R-404A','500 lb','active',true),
 ('00000000-0000-0000-0000-0000000001f3','00000000-0000-0000-0000-0000000001e1','Rooftop Unit','Carrier','48TCED08A2A5','2218G30111','2018-03-20','R-410A','7.5 ton','active',true),
 ('00000000-0000-0000-0000-0000000001f4','00000000-0000-0000-0000-0000000001e2','Reach-in Freezer','True','T-49F-HC','9087711','2020-09-15','R-290','2-door','active',true),
 ('00000000-0000-0000-0000-0000000001f5','00000000-0000-0000-0000-0000000001e2','Walk-in Freezer Condensing Unit','Copeland','FJAM-A250-CFV','22A90812','2017-11-01','R-404A','2.5 HP','active',true),
 ('00000000-0000-0000-0000-0000000001f6','00000000-0000-0000-0000-0000000001e3','Walk-in Cooler Evaporator','Bohn','ADT104AJ','B20M55120','2020-02-10','R-404A','10,400 BTU','active',true),
 ('00000000-0000-0000-0000-0000000001f7','00000000-0000-0000-0000-0000000001e3','Rooftop Unit','Trane','YSC060H3','213410987L','2016-05-05','R-410A','5 ton','active',true),
 ('00000000-0000-0000-0000-0000000001f8','00000000-0000-0000-0000-0000000001e4','Display Case Rack','Hussmann','PROTOCOL-6','HU55009','2015-08-22','R-448A','6 circuit','active',true),
 ('00000000-0000-0000-0000-0000000001f9','00000000-0000-0000-0000-0000000001e5','Rooftop Unit','Lennox','LGH120H4B','5619D07788','2019-07-30','R-410A','10 ton','active',true);

insert into public.job_groups(id,name,color,default_description,default_instructions,default_checklist,default_duration_min,default_priority,is_demo) values
 ('00000000-0000-0000-0000-0000000001aa','Refrigeration Service','#0891b2','Refrigeration service call — diagnose and repair.','Check box temp, evaporator, condensing unit, defrost. Record pressures.', array['Record box temperature','Inspect evaporator coil & fans','Check defrost operation','Record suction/head pressures','Check door gasket & heaters'],90,'high',true),
 ('00000000-0000-0000-0000-0000000001ab','Ice Machine PM','#7c3aed','Ice machine preventive maintenance and cleaning.','Clean and sanitize per manufacturer. Replace water filter if due.', array['Shut down & empty bin','Run cleaner cycle','Sanitize','Inspect water filter','Verify harvest cycle'],60,'normal',true),
 ('00000000-0000-0000-0000-0000000001ac','RTU Quarterly PM','#16a34a','Rooftop unit quarterly maintenance.','Replace filters, check belts, clean coils as needed.', array['Replace filters','Inspect belts','Check amp draw','Clean condenser coil','Check economizer'],75,'normal',true);
insert into public.job_group_line_items(job_group_id,price_book_item_id,description,line_type,qty,unit_price) values
 ('00000000-0000-0000-0000-0000000001aa','00000000-0000-0000-0000-0000000001c3','TRIP CHARGE STANDARD','service_call',1,135),
 ('00000000-0000-0000-0000-0000000001aa','00000000-0000-0000-0000-0000000001c4','LABOR REFRIGERATION TECH','labor',1,115),
 ('00000000-0000-0000-0000-0000000001ab','00000000-0000-0000-0000-0000000001c9','ICE MACHINE CLEANER 16OZ','material',1,32),
 ('00000000-0000-0000-0000-0000000001ab','00000000-0000-0000-0000-0000000001c4','LABOR REFRIGERATION TECH','labor',1,115);

insert into public.work_orders(id,customer_id,location_id,job_group_id,status,status_code_id,priority,description,tech_instructions,checklist,scheduled_date,scheduled_start,scheduled_end,duration_min,sort_order,summary_id,po_number,project_manager_id,price_level_id,custom,is_demo) values
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-0000000001d1','00000000-0000-0000-0000-0000000001e1','00000000-0000-0000-0000-0000000001aa','scheduled',(select id from status_codes where code='!'),'high',
  'WALK-IN COOLER AT 48F. CUSTOMER STATES PRODUCT WARM SINCE LAST NIGHT. CHECK EVAP FANS AND DEFROST TIMER. UNIT SERVICED: WALK-IN COOLER CONDENSING UNIT.','Check box temp, evaporator, condensing unit, defrost.',
  '[{"label":"Record box temperature","done":false},{"label":"Inspect evaporator coil & fans","done":false},{"label":"Check defrost operation","done":false}]',current_date,current_date + time '13:00',current_date + time '14:30',90,0,(select id from summaries where name='WALK-IN COOLER WARM'),'BB-7781',(select id from project_managers where name='Gary Lindqvist'),null,'{"call_back":false,"dl_warranty":false}',true),
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-0000000001d1','00000000-0000-0000-0000-0000000001e2','00000000-0000-0000-0000-0000000001ab','scheduled',(select id from status_codes where code='O'),'normal',
  'QUARTERLY ICE MACHINE PM PER RSN SUBSCRIPTION. CLEAN AND SANITIZE, INSPECT WATER FILTER.','Clean and sanitize per manufacturer.','[{"label":"Run cleaner cycle","done":false},{"label":"Sanitize","done":false}]',current_date,current_date + time '15:00',current_date + time '16:00',60,1,(select id from summaries where name='PREVENTIVE MAINTENANCE'),null,null,null,'{}',true),
 ('00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-0000000001d2','00000000-0000-0000-0000-0000000001e3','00000000-0000-0000-0000-0000000001aa','scheduled',(select id from status_codes where code='O'),'normal',
  'EVAPORATOR ICING UP IN WALK-IN. CUSTOMER DEFROSTED MANUALLY TWICE THIS WEEK.','Check defrost termination and drain heater.','[{"label":"Check defrost operation","done":false}]',current_date,current_date + time '14:00',current_date + time '15:30',90,0,(select id from summaries where name='WALK-IN COOLER WARM'),'HLB-221',(select id from project_managers where name='Renee Watts'),null,'{"call_back":true}',true),
 ('00000000-0000-0000-0000-000000000204','00000000-0000-0000-0000-0000000001d3','00000000-0000-0000-0000-0000000001e4','00000000-0000-0000-0000-0000000001ac','scheduled',(select id from status_codes where code='O'),'normal',
  'QUARTERLY RTU PM — CONTRACT. REPLACE FILTERS, CHECK BELTS, CLEAN COILS.','Replace filters, check belts.','[{"label":"Replace filters","done":false},{"label":"Inspect belts","done":false},{"label":"Check amp draw","done":false}]',current_date,current_date + time '16:00',current_date + time '17:15',75,1,(select id from summaries where name='PREVENTIVE MAINTENANCE'),'NG-PO-5521',(select id from project_managers where name='Gary Lindqvist'),null,'{"mfc_warranty":false}',true),
 ('00000000-0000-0000-0000-000000000205','00000000-0000-0000-0000-0000000001d3','00000000-0000-0000-0000-0000000001e5','00000000-0000-0000-0000-0000000001aa','unscheduled',(select id from status_codes where code='U'),'high',
  'DAIRY CASE RUNNING WARM 45F. ROOFTOP RACK ALARM.','',  '[]',null,null,null,90,0,(select id from summaries where name='FREEZER NOT HOLDING TEMP'),null,null,null,'{}',true);

insert into public.work_order_assignments(work_order_id,employee_id,is_lead,slot,role_id,labor_type_id) values
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-0000000000e1',true,null,null,null),
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-0000000000e3',false,1,(select id from assistant_roles where name='Helper'),(select id from labor_types where name='Regular')),
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-0000000000e1',true,null,null,null),
 ('00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-0000000000e2',true,null,null,null),
 ('00000000-0000-0000-0000-000000000204','00000000-0000-0000-0000-0000000000e4',true,null,null,null),
 ('00000000-0000-0000-0000-000000000204','00000000-0000-0000-0000-0000000000e2',false,1,(select id from assistant_roles where name='Apprentice'),(select id from labor_types where name='Regular'));
insert into public.work_order_equipment(work_order_id,equipment_id) values ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-0000000001f1'),('00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-0000000001f6');
insert into public.work_order_line_items(work_order_id,price_book_item_id,line_type,description,qty,unit_price,unit_cost,taxable,inventory_location_id) values
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-0000000001c1','service_call','TRIP CHARGE CFA RSN SUBSCRIBER',1,110,0,false,null),
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-0000000001c2','labor','LABOR CFA RSN SUBSCRIBER',1.5,80,0,false,null);

-- historical completed job for site history
insert into public.work_orders(id,customer_id,location_id,job_group_id,status,status_code_id,priority,description,completion_notes,checklist,scheduled_date,completed_at,duration_min,summary_id,is_demo) values
 ('00000000-0000-0000-0000-000000000206','00000000-0000-0000-0000-0000000001d1','00000000-0000-0000-0000-0000000001e1','00000000-0000-0000-0000-0000000001aa','completed',(select id from status_codes where code='C'),'normal',
  'WALK-IN COOLER NOT HOLDING TEMP.','Replaced evaporator fan motor. Box down to 36F on departure.','[{"label":"Record box temperature","done":true},{"label":"Inspect evaporator coil & fans","done":true}]',current_date - 40,(current_date - 40) + time '18:00',90,(select id from summaries where name='WALK-IN COOLER WARM'),true);
insert into public.work_order_assignments(work_order_id,employee_id,is_lead) values ('00000000-0000-0000-0000-000000000206','00000000-0000-0000-0000-0000000000e1',true);
insert into public.work_order_equipment(work_order_id,equipment_id) values ('00000000-0000-0000-0000-000000000206','00000000-0000-0000-0000-0000000001f1');
insert into public.work_order_line_items(work_order_id,price_book_item_id,line_type,description,qty,unit_price,unit_cost,taxable,model_number,serial_number,equipment_id,inventory_location_id) values
 ('00000000-0000-0000-0000-000000000206','00000000-0000-0000-0000-0000000001c1','service_call','TRIP CHARGE CFA RSN SUBSCRIBER',1,110,0,false,null,null,null,null),
 ('00000000-0000-0000-0000-000000000206','00000000-0000-0000-0000-0000000001c5','material','EVAPORATOR FAN MOTOR 9W 115V',1,80.1,28.5,true,'PTN030H2B','T19K04321','00000000-0000-0000-0000-0000000001f1','00000000-0000-0000-0000-0000000001b1');
insert into public.invoices(work_order_id,customer_id,status,subtotal,tax,total,amount_paid,issued_at,due_at) values
 ('00000000-0000-0000-0000-000000000206','00000000-0000-0000-0000-0000000001d1','sent',190.10,6.61,196.71,0,current_date - 39,current_date - 9);

-- backfill status codes on existing work orders
update public.work_orders w set status_code_id = (select id from public.status_codes s where s.maps_to=w.status order by sort limit 1) where status_code_id is null;
