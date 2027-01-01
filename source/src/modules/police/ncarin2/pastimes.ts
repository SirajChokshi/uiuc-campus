const MORE = /^(Go bowling|Play (pool|foosball|ping-pong|the piano|the arcade game)|Use vending machine|Drink from (the )?fountain|Run on the treadmill|Turn (on|off) the TV|Use emergency phone|Use bike repair stand|Browse little library|Read the board)$|^Find the entrance to |: closed, opens /;

export const idlePastime = (label: string) => MORE.test(label);
