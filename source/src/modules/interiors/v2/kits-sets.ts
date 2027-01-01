
export type Era ='classic' |'plain' |'modern';
export type Kit = Record<string, string>;

const art = (s: string) => s.split(' ').map((a) => (a === 'print' ? 'hd_hall_framed_print' : `hd_art_${a}`)).join(' ');

export const WORK: Record<Era, Kit> = {
  classic: {
    sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'hd_var_acad_chair_lounge_a', coffee_table: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    desk: 'hd_var_acad_desk_office_b', office_chair: 'acad_chair_conference',
    chair: 'uiuc_shebik_chair acad_chair_library', pupil: 'hd_var_acad_chair_student_a',
    table: 'hd_var_acad_table_group_study_a', study: 'acad_table_group_study', cafe_table: 'com_table_two_top',
    student_desk: 'acad_desk_student', instructor: 'acad_podium_instructor', seat_row: 'hd_var_acad_lecture_seats_row_b',
    reading_table: 'uiuc_shebik_reading_table hd_var_acad_reading_table_a', stacks: 'hd_var_acad_library_stacks_a',
    computer: 'acad_monitor_keyboard', high_table: 'hd_var_com_table_high_a', stool: 'hd_var_com_stool_bar_a',
    art: art('academic_river_valley academic_coneflowers cafe_still_life'),
  },
  plain: {
    sofa: 'acad_sofa_lounge', armchair: 'hd_var_acad_chair_lounge_b', coffee_table: 'acad_table_coffee', rug: 'home_rug',
    desk: 'acad_desk_office', office_chair: 'acad_chair_task',
    chair: 'uiuc_grainger_chair hd_var_acad_chair_library_b', pupil: 'acad_chair_student',
    table: 'acad_table_group_study', cafe_table: 'uiuc_intermezzo_table com_table_two_top',
    student_desk: 'hd_var_acad_desk_student_b', instructor: 'acad_instructor_desk', seat_row: 'acad_lecture_seats_row',
    reading_table: 'uiuc_grainger_table acad_reading_table', stacks: 'uiuc_main_stacks acad_library_stacks',
    computer: 'hd_var_acad_monitor_keyboard_b', high_table: 'com_table_high', stool: 'com_stool_bar',
    art: art('academic_coneflowers academic_ink_mountains home_lake_dusk'),
  },
  modern: {
    sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'acad_chair_lounge', coffee_table: 'acad_table_coffee', rug: 'hd_var_home_rug_a',
    desk: 'hd_var_acad_desk_office_a', office_chair: 'hd_var_acad_chair_task_b', lab_chair: 'uiuc_active_learning_chair',
    chair: 'uiuc_ike_dining_chair hd_var_acad_chair_student_a', pupil: 'hd_var_acad_chair_student_b',
    table: 'hd_var_acad_table_group_study_b', cafe_table: 'hd_var_com_table_bistro_round_a',
    student_desk: 'hd_var_acad_desk_student_a', instructor: 'acad_instructor_desk', seat_row: 'hd_var_acad_lecture_seats_row_a',
    reading_table: 'hd_var_acad_reading_table_b', stacks: 'hd_var_acad_library_stacks_b',
    computer: 'hd_var_acad_monitor_keyboard_a', high_table: 'hd_var_com_table_high_b', stool: 'hd_var_com_stool_bar_b',
    art: art('academic_colonnade print home_lake_dusk'),
  },
};

export const TRADES: Record<string, Kit> = {
  research: { art: art('academic_nebula academic_star_chart academic_coneflowers') },
  campus: { art: art('academic_river_valley academic_lecture academic_star_chart') },
  clinic: {
    sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'hd_var_acad_chair_lounge_b', coffee_table: 'acad_table_coffee', rug: 'home_rug',
    chair: 'hd_var_com_chair_shell_b', desk: 'hd_var_acad_desk_office_a', office_chair: 'acad_chair_task',
    table: 'acad_table_group_study', cafe_table: 'uiuc_intermezzo_table com_table_two_top',
    art: art('home_lake_dusk academic_ink_mountains academic_coneflowers'),
  },
  worship: {
    sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'acad_chair_lounge', rug: 'hd_var_home_rug_b',
    chair: 'hd_var_acad_chair_library_a', pupil: 'hd_var_acad_chair_student_a', instructor: 'acad_podium_instructor',
    art: art('academic_river_valley bar_farm_sunset academic_coneflowers'),
  },
  works: {
    sofa: 'home_sofa_leather', armchair: 'hd_var_acad_chair_lounge_b', desk: 'acad_desk_office', office_chair: 'acad_chair_task',
    chair: 'acad_chair_student', table: 'acad_table_group_study',
    art: art('bar_farm_sunset home_lake_dusk academic_colonnade'),
  },
  sport: {
    sofa: 'acad_sofa_lounge', armchair: 'hd_var_acad_chair_lounge_b', chair: 'acad_chair_student', pupil: 'acad_chair_student',
    office_chair: 'hd_var_acad_chair_task_b', art: art('home_canyon home_lake_dusk academic_colonnade'),
  },
};

export const HOME: Record<Era, Kit> = {
  classic: {
    sofa: 'hd_var_home_sofa_b', armchair: 'hd_var_home_armchair_b', coffee_table: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    chair: 'uiuc_shebik_chair acad_chair_library', table: 'home_dining_table', cafe_table: 'home_dining_table_round',
    bed: 'hd_var_home_bed_queen_a', small_bed: 'hd_var_home_bed_full_a', dresser: 'home_dresser', office_chair: 'hd_var_home_desk_chair_b',
    kitchen_counter: 'hd_var_home_kitchen_run_a', stool: 'hd_var_com_stool_bar_a',
    art: art('academic_river_valley home_cove cafe_still_life'),
  },
  plain: {
    sofa: 'home_sofa', armchair: 'home_armchair', coffee_table: 'home_coffee_table', rug: 'home_rug',
    chair: 'home_dining_chair', table: 'home_dining_table', cafe_table: 'home_dining_table_round',
    bed: 'home_bed_queen', small_bed: 'home_bed_full', dresser: 'home_dresser', office_chair: 'home_desk_chair',
    kitchen_counter: 'home_kitchen_run', stool: 'home_bar_stool',
    art: art('home_lake_dusk home_cranes home_bouquet'),
  },
  modern: {
    sofa: 'hd_var_home_sofa_a', armchair: 'hd_var_home_armchair_a', coffee_table: 'hd_var_home_coffee_table_b', rug: 'hd_var_home_rug_a',
    chair: 'hd_var_home_dining_chair_a', table: 'home_dining_table', cafe_table: 'home_dining_table_round',
    bed: 'hd_var_home_bed_queen_b', small_bed: 'hd_var_home_bed_full_b', dresser: 'hd_var_home_dresser_b', office_chair: 'hd_var_home_desk_chair_a',
    kitchen_counter: 'hd_var_home_kitchen_run_b', stool: 'home_bar_stool',
    art: art('home_blush_abstract home_monstera home_cranes'),
  },
};

export const SHARED: Record<string, Kit> = {
  dorm: {
    sofa: 'acad_sofa_lounge', armchair: 'hd_var_acad_chair_lounge_b', coffee_table: 'acad_table_coffee', rug: 'home_rug',
    chair: 'uiuc_ike_dining_chair hd_var_acad_chair_student_a', table: 'uiuc_ike_dining_table acad_table_group_study', cafe_table: 'uiuc_intermezzo_table com_table_two_top',
    art: art('home_canyon home_lake_dusk home_good_company'),
  },
  greek: {
    sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'acad_chair_lounge', coffee_table: 'home_coffee_table', rug: 'hd_var_home_rug_b',
    chair: 'uiuc_shebik_chair acad_chair_library', table: 'home_dining_table',
    art: art('academic_river_valley bar_tall_ships home_cove'),
  },
  hotel: {
    sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'hd_var_home_armchair_b', coffee_table: 'home_coffee_table', rug: 'home_rug',
    chair: 'hd_var_com_chair_shell_b', table: 'com_table_four_top', cafe_table: 'hd_var_com_table_two_top_a',
    art: art('home_lake_dusk home_blush_abstract home_cranes'),
  },
  flats: {
    sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'acad_chair_lounge', coffee_table: 'acad_table_coffee', rug: 'hd_var_home_rug_a',
    chair: 'uiuc_intermezzo_chair hd_var_home_dining_chair_a', table: 'hd_var_acad_table_group_study_b', cafe_table: 'hd_var_com_table_bistro_round_a',
    art: art('home_blush_abstract home_monstera print'),
  },
};

export const FOOD: Record<Era |'canteen', Kit> = {
  classic: {
    chair: 'com_chair_bistro', cafe_table: 'com_table_bistro_round', table: 'com_table_four_top', high_table: 'com_table_high', stool: 'com_stool_bar',
    sofa: 'hd_var_acad_sofa_lounge_a', armchair: 'acad_chair_lounge', coffee_table: 'home_coffee_table',
    art: art('cafe_still_life cafe_sidewalk cafe_coffee_hills'),
  },
  plain: {
    chair: 'hd_var_com_chair_bistro_a', cafe_table: 'hd_var_com_table_two_top_b', table: 'com_table_four_top', high_table: 'hd_var_com_table_high_a', stool: 'hd_var_com_stool_bar_a',
    sofa: 'hd_var_home_sofa_b', armchair: 'acad_chair_lounge', coffee_table: 'home_coffee_table',
    art: art('cafe_citrus cafe_tulips cafe_coffee_hills'),
  },
  modern: {
    chair: 'hd_var_com_chair_shell_a', cafe_table: 'hd_var_com_table_two_top_a', table: 'com_table_four_top', high_table: 'hd_var_com_table_high_b', stool: 'hd_var_com_stool_bar_b',
    sofa: 'hd_var_acad_sofa_lounge_b', armchair: 'hd_var_acad_chair_lounge_b', coffee_table: 'hd_var_home_coffee_table_b',
    art: art('cafe_tulips cafe_citrus home_monstera'),
  },
  canteen: {
    chair: 'uiuc_ike_dining_chair hd_var_acad_chair_student_a', cafe_table: 'uiuc_intermezzo_table com_table_two_top', table: 'uiuc_ike_dining_table com_table_four_top',
    high_table: 'com_table_high', stool: 'com_stool_bar',
    art: art('cafe_coffee_hills cafe_citrus bar_farm_sunset'),
  },
};
