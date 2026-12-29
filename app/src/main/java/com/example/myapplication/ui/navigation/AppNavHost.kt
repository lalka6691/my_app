package com.example.myapplication.ui.navigation

import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import androidx.navigation.navType
import com.example.myapplication.ui.calendar.CalendarScreen
import com.example.myapplication.ui.daycard.DayCardScreen
import com.example.myapplication.ui.record.RecordScreen
import com.example.myapplication.ui.search.SearchScreen
import com.example.myapplication.ui.weekly.WeeklySummaryScreen

object AppScreens {
    const val Record = "record"
    const val Calendar = "calendar"
    const val DayCard = "day_card"
    const val Search = "search"
    const val Weekly = "weekly"
}

@Composable
fun AppNavHost() {
    val navController = rememberNavController()

    Surface(
        modifier = androidx.compose.ui.Modifier.fillMaxSize(),
        color = androidx.compose.material3.MaterialTheme.colorScheme.surface
    ) {
        NavHost(
            navController = navController,
            startDestination = AppScreens.Record
        ) {
            composable(route = AppScreens.Record) {
                RecordScreen(
                    onCalendarClick = { navController.navigate(AppScreens.Calendar) },
                    onDayCardClick = { date ->
                        navController.navigate("${AppScreens.DayCard}/$date")
                    }
                )
            }
            composable(
                route = "${AppScreens.Calendar}/{date}",
                arguments = listOf(navArgument("date") { type = androidx.navigation.navType.StringType })
            ) { backStackEntry ->
                val date = backStackEntry.arguments?.getString("date")
                CalendarScreen(
                    onDayClick = { dayDate ->
                        navController.navigate("${AppScreens.DayCard}/$dayDate")
                    },
                    onWeeklyClick = { navController.navigate(AppScreens.Weekly) },
                    onSearchClick = { navController.navigate(AppScreens.Search) },
                    onBack = { navController.popBackStack() },
                    selectedDate = date
                )
            }
            composable(
                route = "${AppScreens.DayCard}/{date}",
                arguments = listOf(navArgument("date") { type = androidx.navigation.navType.StringType })
            ) { backStackEntry ->
                val date = backStackEntry.arguments?.getString("date")
                DayCardScreen(
                    date = date ?: "",
                    onBack = { navController.popBackStack() },
                    onCalendarClick = { navController.popBackStack() },
                    onWeeklyClick = { navController.navigate(AppScreens.Weekly) },
                    onSearchClick = { navController.navigate(AppScreens.Search) }
                )
            }
            composable(route = AppScreens.Search) {
                SearchScreen(
                    onDayCardClick = { date ->
                        navController.navigate("${AppScreens.DayCard}/$date")
                    },
                    onBack = { navController.popBackStack() }
                )
            }
            composable(route = AppScreens.Weekly) {
                WeeklySummaryScreen(
                    onBack = { navController.popBackStack() },
                    onCalendarClick = { navController.popBackStack() }
                )
            }
        }
    }
}